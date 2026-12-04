import type { CredentialReference } from "../../shared/credential-protocol.js";
import { providerRequestAuthority } from "./transport.js";
import { RequestLifecycle, type RequestOwner } from "./request-lifecycle.js";
import type { ConfiguredProvider } from "./provider.js";
import type {
  TranslationBatchRequest,
  TranslationBatchResult,
  TranslationProgressHandler,
} from "./types.js";
import type { ProviderTransport, ProviderTransportResponse } from "./transport.js";
import { claudeApiError, claudeApiUrl, claudeRequestHeaders } from "./claude-api.js";
import { protocolError } from "./errors.js";
import { buildClaudeTranslationTask, type TranslationTaskInput } from "./translation-task.js";
import { runTranslationBatches } from "./translation-batches.js";
import { normalizeClaudeOutput, validateStrictIdOutput } from "./validation.js";

const REQUEST_TIMEOUT_MS = 60_000;

export class ClaudeProvider implements ConfiguredProvider {
  private readonly messagesUrl: string;
  private readonly requests = new RequestLifecycle<undefined>();
  private thinkingCapability: "disabled" | "omitted" = "disabled";
  private structuredOutputCapability: "json-schema" | "omitted" = "json-schema";

  constructor(
    private readonly config: {
      endpoint: string;
      model: string;
      credential?: CredentialReference;
      senderId?: string;
      proxyMode?: "system" | "direct";
    },
    private readonly transport: ProviderTransport,
  ) {
    this.messagesUrl = claudeApiUrl(config.endpoint, "messages");
    if (!config.model.trim()) throw new Error("MODEL_REQUIRED");
  }

  async testConnection(testId: string): Promise<{ model: string }> {
    const owner = this.requests.beginRequired({
      senderId: this.config.senderId ?? "provider",
      operation: "test",
      requestId: testId,
      context: undefined,
    });
    try {
      const response = await this.send(
        owner,
        testId,
        { targetLanguage: "es", targets: [{ id: "c1", text: "hello" }] },
        REQUEST_TIMEOUT_MS,
      );
      this.requests.assertActive(owner);
      this.parseResponse(["c1"], response);
      return { model: this.config.model };
    } finally {
      this.requests.finish(owner);
    }
  }

  async attempt(
    request: TranslationBatchRequest,
    onProgress?: TranslationProgressHandler,
    assertAuthorized?: () => void,
  ): Promise<TranslationBatchResult> {
    const owner = this.requests.beginRequired({
      senderId: this.config.senderId ?? "provider",
      operation: "translation",
      requestId: request.requestId,
      context: undefined,
      assertAuthorized,
    });
    try {
      return await runTranslationBatches(
        request,
        async (jobId, items) => {
          const response = await this.send(
            owner,
            jobId,
            {
              targetLanguage: request.targetLanguage,
              videoTitle: request.videoTitle,
              targets: items,
            },
            REQUEST_TIMEOUT_MS,
          );
          this.requests.assertActive(owner);
          return this.parseResponse(
            items.map((item) => item.id),
            response,
          );
        },
        () => this.requests.assertActive(owner),
        onProgress,
      );
    } finally {
      this.requests.finish(owner);
    }
  }

  async cancel(requestId: string): Promise<void> {
    await Promise.allSettled([
      this.requests.cancel(this.config.senderId ?? "provider", "test", requestId),
      this.requests.cancel(this.config.senderId ?? "provider", "translation", requestId),
    ]);
  }

  private async send(
    owner: RequestOwner<undefined>,
    jobId: string,
    input: TranslationTaskInput,
    timeoutMs: number,
  ): Promise<ProviderTransportResponse> {
    const task = buildClaudeTranslationTask(input);
    let thinkingCapability = this.thinkingCapability;
    let structuredOutputCapability = this.structuredOutputCapability;
    const fallbackNames: string[] = [];
    while (true) {
      const activeJobId =
        fallbackNames.length === 0 ? jobId : `${jobId}-${fallbackNames.join("-")}`;
      const response = await this.sendRequest(
        owner,
        activeJobId,
        task,
        timeoutMs,
        thinkingCapability,
        structuredOutputCapability,
      );
      this.requests.assertActive(owner);
      if (
        structuredOutputCapability === "json-schema" &&
        this.isStructuredOutputIncompatibility(response)
      ) {
        this.structuredOutputCapability = "omitted";
        structuredOutputCapability = "omitted";
        fallbackNames.push("without-output-config");
        continue;
      }
      if (thinkingCapability === "disabled" && this.isThinkingIncompatibility(response)) {
        this.thinkingCapability = "omitted";
        thinkingCapability = "omitted";
        fallbackNames.push("without-thinking");
        continue;
      }
      return response;
    }
  }

  private async sendRequest(
    owner: RequestOwner<undefined>,
    jobId: string,
    task: ReturnType<typeof buildClaudeTranslationTask>,
    timeoutMs: number,
    thinkingCapability: "disabled" | "omitted",
    structuredOutputCapability: "json-schema" | "omitted",
  ): Promise<ProviderTransportResponse> {
    return this.requests.transport(owner, this.transport).request({
      ...providerRequestAuthority(this.config, "claude", owner),
      jobId,
      method: "POST",
      url: this.messagesUrl,
      headers: claudeRequestHeaders(),
      proxyMode: this.config.proxyMode ?? "system",
      body: {
        model: this.config.model,
        max_tokens: 8192,
        stream: false,
        ...(thinkingCapability === "disabled" ? { thinking: { type: "disabled" } } : {}),
        ...(structuredOutputCapability === "json-schema"
          ? {
              output_config: {
                format: { type: "json_schema", schema: task.outputSchema },
              },
            }
          : {}),
        system: task.systemMessage,
        messages: [{ role: "user", content: task.userMessage }],
      },
      timeoutMs,
      maxResponseBytes: 1_048_576,
    });
  }

  private isThinkingIncompatibility(response: ProviderTransportResponse): boolean {
    if (response.statusCode !== 400 && response.statusCode !== 422) return false;
    const detail = response.bodyText.slice(0, 16_384);
    return (
      /thinking/i.test(detail) &&
      /(disabled|unsupported|not supported|unknown|unrecognized|unexpected|invalid)/i.test(detail)
    );
  }

  private isStructuredOutputIncompatibility(response: ProviderTransportResponse): boolean {
    if (response.statusCode !== 400 && response.statusCode !== 422) return false;
    const detail = response.bodyText.slice(0, 16_384);
    return (
      /(output[_ .-]?config|json[_ -]?schema|structured[_ -]?outputs?)/i.test(detail) &&
      /(not supported|unsupported|does not support|unknown|unrecognized|unexpected|not allowed|not permitted)/i.test(
        detail,
      )
    );
  }

  private parseResponse(
    requestedIds: string[],
    response: ProviderTransportResponse,
  ): TranslationBatchResult {
    if (response.statusCode < 200 || response.statusCode >= 300)
      throw claudeApiError(response.statusCode, response.headers, response.bodyText, "messages");
    let parsed: Record<string, unknown>;
    try {
      const value: unknown = JSON.parse(response.bodyText);
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
      parsed = value as Record<string, unknown>;
    } catch {
      throw protocolError("CLAUDE_MALFORMED_JSON");
    }
    const content = parsed.content;
    const stopDetails = parsed.stop_details;
    const refusal =
      parsed.stop_reason === "refusal" ||
      (stopDetails &&
        typeof stopDetails === "object" &&
        !Array.isArray(stopDetails) &&
        (stopDetails as Record<string, unknown>).type === "refusal") ||
      (Array.isArray(content) &&
        content.some(
          (block) =>
            block &&
            typeof block === "object" &&
            !Array.isArray(block) &&
            (block as Record<string, unknown>).type === "refusal",
        ));
    if (refusal) throw protocolError("CLAUDE_REFUSAL", "refusal");
    if (
      parsed.type !== "message" ||
      parsed.role !== "assistant" ||
      (parsed.stop_reason !== undefined && parsed.stop_reason !== "end_turn") ||
      !Array.isArray(content)
    )
      throw protocolError("CLAUDE_MALFORMED_OUTPUT");
    const textBlocks = content.flatMap((block) => {
      if (!block || typeof block !== "object" || Array.isArray(block)) return [];
      const record = block as Record<string, unknown>;
      return record.type === "text" && typeof record.text === "string" ? [record.text] : [];
    });
    const candidate = textBlocks.join("");
    if (textBlocks.length === 0 || !candidate.trim()) throw protocolError("CLAUDE_EMPTY_OUTPUT");
    let validated: TranslationBatchResult;
    try {
      const output = normalizeClaudeOutput(requestedIds, candidate);
      validated = validateStrictIdOutput(requestedIds, output);
    } catch {
      throw protocolError("CLAUDE_MALFORMED_OUTPUT");
    }
    const usage = parsed.usage;
    const usageRecord =
      usage && typeof usage === "object" && !Array.isArray(usage)
        ? (usage as Record<string, unknown>)
        : undefined;
    const inputUsage = this.safeUsage(usageRecord?.input_tokens);
    const outputUsage = this.safeUsage(usageRecord?.output_tokens);
    const providerRequestId = response.headers["request-id"];
    return {
      translations: validated.translations,
      ...(inputUsage !== undefined || outputUsage !== undefined
        ? {
            usage: {
              ...(inputUsage === undefined ? {} : { input: inputUsage }),
              ...(outputUsage === undefined ? {} : { output: outputUsage }),
            },
          }
        : {}),
      ...(typeof providerRequestId === "string" &&
      /^[A-Za-z0-9_.:-]{1,128}$/.test(providerRequestId)
        ? { providerRequestId }
        : {}),
    };
  }

  private safeUsage(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
  }
}
