import {
  credentialAssert,
  credentialIdentity,
  credentialInteger,
  credentialRecord,
  parseCredentialEnvelope,
  parseCredentialSnapshot,
  credentialDecode,
  credentialText,
  credentialSourceArray,
  CREDENTIAL_LIMITS,
  type CredentialEnvelope,
} from "../../shared/credential-protocol.js";
import { identityHash, sha256Hex } from "./identity.js";

export type ProviderDraftRequest = RpcEnvelope<{
  sidebarInstanceId: string;
  drawerId: string;
  frame: CredentialEnvelope;
}>;
export function parseProviderDraftRequest(
  value: unknown,
  purpose: "draft-test" | "draft-models",
): ProviderDraftRequest {
  const message = parseEnvelope(value);
  const p = credentialRecord(message.payload, ["sidebarInstanceId", "drawerId", "frame"]);
  const frame = parseCredentialEnvelope(p.frame);
  const bytes = credentialDecode(frame.snapshotBytes, CREDENTIAL_LIMITS.documentBytes);
  const snapshot = parseCredentialSnapshot(JSON.parse(credentialText(bytes)));
  credentialAssert(
    credentialIdentity(p.sidebarInstanceId) &&
      credentialIdentity(p.drawerId) &&
      frame.context.requestId === message.requestId &&
      snapshot.purpose === purpose &&
      frame.context.purpose === purpose &&
      frame.context.kind === snapshot.kind &&
      sha256Hex(bytes) === frame.context.snapshotDigest &&
      JSON.stringify(credentialSourceArray(snapshot.sourceProfile)) ===
        JSON.stringify(credentialSourceArray(frame.context.sourceProfile)) &&
      identityHash({
        kind: snapshot.kind,
        endpoint: snapshot.endpoint,
        proxyMode: snapshot.proxyMode,
      }) === frame.context.endpointFingerprint,
  );
  return {
    ...message,
    payload: { sidebarInstanceId: p.sidebarInstanceId, drawerId: p.drawerId, frame },
  };
}

export function providerDraftSnapshot(message: ProviderDraftRequest) {
  return parseCredentialSnapshot(
    JSON.parse(
      credentialText(
        credentialDecode(message.payload.frame.snapshotBytes, CREDENTIAL_LIMITS.documentBytes),
      ),
    ),
  );
}
import type { SaveProfileInput } from "../providers/profiles.js";
export interface RpcEnvelope<T = unknown> {
  requestId: string;
  revision: number;
  payload: T;
}

import type { TranslationBatchProgress, TranslationBatchRequest } from "../providers/types.js";
import type { ProviderErrorCategory } from "../providers/types.js";
import type {
  ActivationReference,
  AuthorityProfile,
  AuthoritySnapshot,
  ProfileActivationResult,
} from "./types.js";
import { isTargetLanguageId } from "./target-languages.js";
import { isVideoTitle } from "./video-title.js";
import { USER_ACTIONS, type UserActionCode } from "./status.js";
import { isOverlayPosition, isOverlayRegion, type OverlayRegion } from "./overlay-position.js";
import {
  createFontResolution,
  isColorStyleField,
  isSubtitleStyleField,
  isSubtitleStyleValue,
  isSubtitleTextStyle,
  type FontResolution,
  type SubtitleStyleField,
  type SubtitleTextStyle,
} from "./subtitle-style.js";

export type OverlayPositionRequest = RpcEnvelope<{ position: number }>;

export interface OverlayPositionStateMessage {
  phase: "snapshot" | "preview" | "committed" | "reverted";
  position: number;
  committedPosition: number;
  intentSequence: number;
  committedRevision: number;
}

export type OverlayPositionSaveResult =
  | {
      requestId: string;
      ok: true;
      position: number;
      intentSequence: number;
      committedRevision: number;
    }
  | {
      requestId: string;
      ok: false;
      code: "OVERLAY_POSITION_SAVE_FAILED";
      userAction: "NONE";
      committedPosition: number;
      intentSequence: number;
      committedRevision: number;
    };

export interface OverlayLayoutMessage {
  renderRevision: number;
  position: number;
  region: OverlayRegion;
  style: SubtitleTextStyle;
}

export interface OverlayRenderMessage extends OverlayLayoutMessage {
  lines: string[];
}

export type SubtitleStyleEditMessage = RpcEnvelope<{
  interactionId: string;
  phase: "preview" | "commit";
  field: SubtitleStyleField;
  value: SubtitleTextStyle[SubtitleStyleField];
}>;

export type SubtitleStylePickerOpenMessage = RpcEnvelope<
  | { kind: "color"; field: "fontColor" | "borderColor" | "backgroundColor" }
  | { kind: "font"; field: "fontFamily" }
>;

export interface SubtitleStyleStateMessage {
  phase: "snapshot" | "preview" | "committed" | "reverted" | "availability";
  liveStyle: SubtitleTextStyle;
  committedStyle: SubtitleTextStyle;
  changedField: SubtitleStyleField | null;
  stateRevision: number;
  latestIntentSequence: number;
  committedRevision: number;
  fontResolution: FontResolution;
}

export type SubtitleStyleSaveResult =
  | {
      requestId: string;
      field: SubtitleStyleField;
      ok: true;
      outcome: "committed" | "superseded";
      intentSequence: number;
      authority: SubtitleStyleStateMessage;
    }
  | {
      requestId: string;
      field: SubtitleStyleField;
      ok: false;
      code: "SUBTITLE_STYLE_SAVE_FAILED";
      userAction: "EDIT_AGAIN";
      intentSequence: number;
      authority: SubtitleStyleStateMessage;
    };

export interface SubtitleStylePickerResult {
  requestId: string;
  outcome: "confirmed" | "cancelled" | "unchanged" | "focused" | "failed";
  authority: SubtitleStyleStateMessage;
}

function exactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).sort().join(",") === [...keys].sort().join(",");
}

function nonNegativeInteger(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0;
}

function parseOverlayPositionRequest(value: unknown): OverlayPositionRequest {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  if (!exactKeys(payload, ["position"]) || !isOverlayPosition(payload.position))
    throw new Error("INVALID_MESSAGE");
  return envelope as OverlayPositionRequest;
}

export const parseOverlayPositionPreview = parseOverlayPositionRequest;
export const parseOverlayPositionSave = parseOverlayPositionRequest;

export function parseOverlayPositionGet(value: unknown): RpcEnvelope<Record<string, never>> {
  const envelope = parseEnvelope(value);
  if (!exactKeys(envelope.payload as Record<string, unknown>, []))
    throw new Error("INVALID_MESSAGE");
  return envelope as RpcEnvelope<Record<string, never>>;
}

export function parseOverlayPositionState(value: unknown): OverlayPositionStateMessage {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (
    !exactKeys(record, [
      "phase",
      "position",
      "committedPosition",
      "intentSequence",
      "committedRevision",
    ]) ||
    !["snapshot", "preview", "committed", "reverted"].includes(String(record.phase)) ||
    !isOverlayPosition(record.position) ||
    !isOverlayPosition(record.committedPosition) ||
    !nonNegativeInteger(record.intentSequence) ||
    !nonNegativeInteger(record.committedRevision) ||
    ((record.phase === "committed" || record.phase === "reverted") &&
      record.position !== record.committedPosition)
  )
    throw new Error("INVALID_MESSAGE");
  return record as unknown as OverlayPositionStateMessage;
}

export function parseOverlayPositionSaveResult(value: unknown): OverlayPositionSaveResult {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  const baseValid =
    typeof record.requestId === "string" &&
    /^[A-Za-z0-9_.-]{1,128}$/.test(record.requestId) &&
    typeof record.ok === "boolean" &&
    nonNegativeInteger(record.intentSequence) &&
    nonNegativeInteger(record.committedRevision);
  if (!baseValid) throw new Error("INVALID_MESSAGE");
  if (
    record.ok === true &&
    exactKeys(record, ["requestId", "ok", "position", "intentSequence", "committedRevision"]) &&
    isOverlayPosition(record.position)
  )
    return record as unknown as OverlayPositionSaveResult;
  if (
    record.ok === false &&
    exactKeys(record, [
      "requestId",
      "ok",
      "code",
      "userAction",
      "committedPosition",
      "intentSequence",
      "committedRevision",
    ]) &&
    record.code === "OVERLAY_POSITION_SAVE_FAILED" &&
    record.userAction === "NONE" &&
    isOverlayPosition(record.committedPosition)
  )
    return record as unknown as OverlayPositionSaveResult;
  throw new Error("INVALID_MESSAGE");
}

export function parseOverlayReady(value: unknown): Record<string, never> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (!exactKeys(record, [])) throw new Error("INVALID_MESSAGE");
  return record as Record<string, never>;
}

function parseOverlayLayoutBase(value: unknown): OverlayLayoutMessage {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (
    !nonNegativeInteger(record.renderRevision) ||
    !isOverlayPosition(record.position) ||
    !isOverlayRegion(record.region) ||
    !isSubtitleTextStyle(record.style)
  )
    throw new Error("INVALID_MESSAGE");
  return record as unknown as OverlayLayoutMessage;
}

export function parseOverlayLayout(value: unknown): OverlayLayoutMessage {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  if (
    !exactKeys(value as Record<string, unknown>, ["renderRevision", "position", "region", "style"])
  )
    throw new Error("INVALID_MESSAGE");
  return parseOverlayLayoutBase(value);
}

export function parseOverlayRender(value: unknown): OverlayRenderMessage {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (!exactKeys(record, ["renderRevision", "lines", "position", "region", "style"]))
    throw new Error("INVALID_MESSAGE");
  const layout = parseOverlayLayoutBase(record);
  if (
    !Array.isArray(record.lines) ||
    record.lines.length === 0 ||
    record.lines.some((line) => typeof line !== "string") ||
    !record.lines.some((line) => typeof line === "string" && line.trim())
  )
    throw new Error("INVALID_MESSAGE");
  return { ...layout, lines: [...record.lines] as string[] };
}

export function parseOverlayClear(value: unknown): { renderRevision: number } {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (!exactKeys(record, ["renderRevision"]) || !nonNegativeInteger(record.renderRevision))
    throw new Error("INVALID_MESSAGE");
  return { renderRevision: record.renderRevision };
}

export function parseSubtitleStyleGet(value: unknown): RpcEnvelope<Record<string, never>> {
  const envelope = parseEnvelope(value);
  if (!exactKeys(envelope.payload as Record<string, unknown>, []))
    throw new Error("INVALID_MESSAGE");
  return envelope as RpcEnvelope<Record<string, never>>;
}

export function parseSubtitleStyleEdit(value: unknown): SubtitleStyleEditMessage {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  if (
    !exactKeys(payload, ["interactionId", "phase", "field", "value"]) ||
    typeof payload.interactionId !== "string" ||
    !/^[A-Za-z0-9_.:-]{1,128}$/.test(payload.interactionId) ||
    (payload.phase !== "preview" && payload.phase !== "commit") ||
    !isSubtitleStyleField(payload.field) ||
    !isSubtitleStyleValue(payload.field, payload.value)
  )
    throw new Error("INVALID_MESSAGE");
  return envelope as SubtitleStyleEditMessage;
}

export function parseSubtitleStylePickerOpen(value: unknown): SubtitleStylePickerOpenMessage {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  if (!exactKeys(payload, ["kind", "field"])) throw new Error("INVALID_MESSAGE");
  if (
    (payload.kind === "color" && isColorStyleField(payload.field)) ||
    (payload.kind === "font" && payload.field === "fontFamily")
  )
    return envelope as SubtitleStylePickerOpenMessage;
  throw new Error("INVALID_MESSAGE");
}

export function parseSubtitleStyleState(value: unknown): SubtitleStyleStateMessage {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (
    !exactKeys(record, [
      "phase",
      "liveStyle",
      "committedStyle",
      "changedField",
      "stateRevision",
      "latestIntentSequence",
      "committedRevision",
      "fontResolution",
    ]) ||
    !["snapshot", "preview", "committed", "reverted", "availability"].includes(
      String(record.phase),
    ) ||
    !isSubtitleTextStyle(record.liveStyle) ||
    !isSubtitleTextStyle(record.committedStyle) ||
    (record.changedField !== null && !isSubtitleStyleField(record.changedField)) ||
    !nonNegativeInteger(record.stateRevision) ||
    !nonNegativeInteger(record.latestIntentSequence) ||
    !nonNegativeInteger(record.committedRevision) ||
    !isFontResolution(record.fontResolution)
  )
    throw new Error("INVALID_MESSAGE");
  return record as unknown as SubtitleStyleStateMessage;
}

export function serializeSubtitleStyleState(
  state: SubtitleStyleStateMessage,
): SubtitleStyleStateMessage {
  const parsed = parseSubtitleStyleState(state);
  return JSON.parse(JSON.stringify(parsed)) as SubtitleStyleStateMessage;
}

export function parseSubtitleStyleSaveResult(value: unknown): SubtitleStyleSaveResult {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  const validBase =
    typeof record.requestId === "string" &&
    /^[A-Za-z0-9_.:-]{1,128}$/.test(record.requestId) &&
    isSubtitleStyleField(record.field) &&
    typeof record.ok === "boolean" &&
    nonNegativeInteger(record.intentSequence);
  if (!validBase) throw new Error("INVALID_MESSAGE");
  if (
    record.ok === true &&
    exactKeys(record, ["requestId", "field", "ok", "outcome", "intentSequence", "authority"]) &&
    (record.outcome === "committed" || record.outcome === "superseded")
  ) {
    parseSubtitleStyleState(record.authority);
    return record as unknown as SubtitleStyleSaveResult;
  }
  if (
    record.ok === false &&
    exactKeys(record, [
      "requestId",
      "field",
      "ok",
      "code",
      "userAction",
      "intentSequence",
      "authority",
    ]) &&
    record.code === "SUBTITLE_STYLE_SAVE_FAILED" &&
    record.userAction === "EDIT_AGAIN"
  ) {
    parseSubtitleStyleState(record.authority);
    return record as unknown as SubtitleStyleSaveResult;
  }
  throw new Error("INVALID_MESSAGE");
}

export function parseSubtitleStylePickerResult(value: unknown): SubtitleStylePickerResult {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (
    !exactKeys(record, ["requestId", "outcome", "authority"]) ||
    typeof record.requestId !== "string" ||
    !/^[A-Za-z0-9_.:-]{1,128}$/.test(record.requestId) ||
    !["confirmed", "cancelled", "unchanged", "focused", "failed"].includes(String(record.outcome))
  )
    throw new Error("INVALID_MESSAGE");
  parseSubtitleStyleState(record.authority);
  return record as unknown as SubtitleStylePickerResult;
}

function isFontResolution(value: unknown): value is FontResolution {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const resolution = value as Record<string, unknown>;
  if (
    !exactKeys(resolution, [
      "preferredFamily",
      "availability",
      "effectiveFamily",
      "fallbackActive",
      "catalogRevision",
    ]) ||
    (resolution.availability !== "available" &&
      resolution.availability !== "unavailable" &&
      resolution.availability !== "unknown") ||
    typeof resolution.fallbackActive !== "boolean" ||
    !nonNegativeInteger(resolution.catalogRevision)
  )
    return false;
  try {
    const expected = createFontResolution(
      resolution.preferredFamily as string | null,
      resolution.availability,
      resolution.catalogRevision,
    );
    return (
      resolution.effectiveFamily === expected.effectiveFamily &&
      resolution.fallbackActive === expected.fallbackActive
    );
  } catch {
    return false;
  }
}

export type TargetLanguageSaveMessage = RpcEnvelope<{ targetLanguage: string }>;

export function parseTargetLanguageSave(value: unknown): TargetLanguageSaveMessage {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  if (
    Object.keys(payload).sort().join(",") !== "targetLanguage" ||
    !isTargetLanguageId(payload.targetLanguage)
  )
    throw new Error("INVALID_TARGET_LANGUAGE");
  return envelope as TargetLanguageSaveMessage;
}

export function parseTargetLanguageSaved(value: unknown): {
  requestId: string;
  targetLanguage: string;
} {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).sort().join(",") !== "requestId,targetLanguage" ||
    typeof record.requestId !== "string" ||
    !isTargetLanguageId(record.targetLanguage)
  )
    throw new Error("INVALID_MESSAGE");
  return { requestId: record.requestId, targetLanguage: record.targetLanguage };
}

export function parseLanguageOperationResult(value: unknown): {
  requestId: string;
  ok: boolean;
  action: "languages";
  targetLanguage?: string;
  targetLanguageRevision?: number;
} {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  const allowed = new Set([
    "requestId",
    "ok",
    "action",
    "targetLanguage",
    "targetLanguageRevision",
  ]);
  if (
    Object.keys(record).some((key) => !allowed.has(key)) ||
    typeof record.requestId !== "string" ||
    typeof record.ok !== "boolean" ||
    record.action !== "languages" ||
    (record.targetLanguage !== undefined && !isTargetLanguageId(record.targetLanguage)) ||
    (record.targetLanguageRevision !== undefined &&
      (!Number.isInteger(record.targetLanguageRevision) ||
        (record.targetLanguageRevision as number) < 1))
  )
    throw new Error("INVALID_MESSAGE");
  return record as ReturnType<typeof parseLanguageOperationResult>;
}

export function parseLanguageOperationError(value: unknown): {
  requestId: string;
  code: "INVALID_TARGET_LANGUAGE" | "TARGET_LANGUAGE_SAVE_FAILED";
  userAction: "NONE";
} {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).sort().join(",") !== "code,requestId,userAction" ||
    typeof record.requestId !== "string" ||
    (record.code !== "INVALID_TARGET_LANGUAGE" && record.code !== "TARGET_LANGUAGE_SAVE_FAILED") ||
    record.userAction !== "NONE"
  )
    throw new Error("INVALID_MESSAGE");
  return record as ReturnType<typeof parseLanguageOperationError>;
}

export const SIDEBAR_MESSAGE_NAMES = [
  "ui:ready",
  "ui:poll",
  "defaults:save",
  "profile:save-prepare",
  "profile:save-commit",
  "profile-activation:set",
  "profile:delete-request",
  "provider:test",
  "provider:test-cancel",
  "provider:models",
  "provider:draft-models",
  "provider:draft-test",
  "provider:models-cancel",
  "translation:set-enabled",
  "subtitle:retry-preparation",
] as const;

export interface RetrySubtitlePreparationPayload {
  requestId: string;
  revision: number;
  payload: Record<string, never>;
}

export interface SafeSourcePreparationMessage {
  state:
    | "preparing"
    | "ready"
    | "unsupportedType"
    | "remoteUnsupported"
    | "emptyOrUnreadable"
    | "timedOut"
    | "failed"
    | "invalidated";
  origin: "embedded";
  codec?: "subrip" | "ass" | "ssa" | "mov_text";
  cueCount?: number;
  canRetry: boolean;
  canReselect: boolean;
}

export function parseRetrySubtitlePreparation(value: unknown): RetrySubtitlePreparationPayload {
  const envelope = parseEnvelope(value);
  if (Object.keys(envelope.payload as Record<string, unknown>).length !== 0)
    throw new Error("INVALID_MESSAGE");
  return envelope as RetrySubtitlePreparationPayload;
}

export const GLOBAL_MESSAGE_NAMES = [
  "defaults:save",
  "profiles:list",
  "profile:save-prepare",
  "profile:save-commit",
  "profile:delete",
  "profile-activation:get",
  "profile-activation:set",
  "provider:test",
  "provider:test-cancel",
  "provider:models",
  "provider:draft-models",
  "provider:draft-test",
  "provider:models-cancel",
  "provider:attempt",
  "provider:cancel",
] as const;

export const PROVIDER_ATTEMPT_EVENT_NAMES = [
  "provider:attempt-progress",
  "provider:attempt-result",
  "provider:attempt-error",
] as const;

function opaqueIdentity(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_.:-]{1,256}$/.test(value);
}

export function parseProviderAttempt(value: unknown): RpcEnvelope<TranslationBatchRequest> {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  if (
    !exactKeys(payload, [
      "playerId",
      "requestId",
      "batchId",
      "sessionId",
      "sessionEpoch",
      "windowEpoch",
      "authorityId",
      "activationGeneration",
      "profileId",
      "profileRevision",
      "endpointFingerprint",
      "targetLanguage",
      ...(payload.videoTitle === undefined ? [] : ["videoTitle"]),
      "items",
    ]) ||
    !opaqueIdentity(payload.playerId) ||
    !opaqueIdentity(payload.requestId) ||
    payload.requestId !== envelope.requestId ||
    !opaqueIdentity(payload.batchId) ||
    !opaqueIdentity(payload.sessionId) ||
    !nonNegativeInteger(payload.sessionEpoch) ||
    !nonNegativeInteger(payload.windowEpoch) ||
    !opaqueIdentity(payload.authorityId) ||
    !nonNegativeInteger(payload.activationGeneration) ||
    !opaqueIdentity(payload.profileId) ||
    !Number.isInteger(payload.profileRevision) ||
    (payload.profileRevision as number) < 1 ||
    !opaqueIdentity(payload.endpointFingerprint) ||
    !isTargetLanguageId(payload.targetLanguage) ||
    !Array.isArray(payload.items) ||
    (payload.videoTitle !== undefined && !isVideoTitle(payload.videoTitle)) ||
    payload.items.length === 0 ||
    payload.items.length > 25
  )
    throw new Error("INVALID_PROVIDER_ATTEMPT");

  const ids = new Set<string>();
  let codePoints = 0;
  for (const value of payload.items) {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("INVALID_PROVIDER_ATTEMPT");
    const item = value as Record<string, unknown>;
    const optionalKeys = [
      ...(item.contextPrevious === undefined ? [] : ["contextPrevious"]),
      ...(item.contextNext === undefined ? [] : ["contextNext"]),
    ];
    if (
      !exactKeys(item, ["id", "text", ...optionalKeys]) ||
      !opaqueIdentity(item.id) ||
      ids.has(item.id) ||
      typeof item.text !== "string" ||
      !item.text.trim() ||
      (item.contextPrevious !== undefined && typeof item.contextPrevious !== "string") ||
      (item.contextNext !== undefined && typeof item.contextNext !== "string")
    )
      throw new Error("INVALID_PROVIDER_ATTEMPT");
    ids.add(item.id);
    codePoints += [...item.text].length;
    const contextCodePoints =
      [...String(item.contextPrevious ?? "")].length + [...String(item.contextNext ?? "")].length;
    if (contextCodePoints > 500) throw new Error("INVALID_PROVIDER_ATTEMPT");
  }
  if (codePoints > 5_000) throw new Error("INVALID_PROVIDER_ATTEMPT");
  return envelope as RpcEnvelope<TranslationBatchRequest>;
}

export function parseTranslationBatchProgress(value: unknown): TranslationBatchProgress {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_PROVIDER_PROGRESS");
  const record = value as Record<string, unknown>;
  const allowed = new Set(["translations", "providerRequestId", "usage"]);
  if (Object.keys(record).some((key) => !allowed.has(key)) || !Array.isArray(record.translations))
    throw new Error("INVALID_PROVIDER_PROGRESS");
  const translations = record.translations.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item))
      throw new Error("INVALID_PROVIDER_PROGRESS");
    const translation = item as Record<string, unknown>;
    if (
      Object.keys(translation).sort().join(",") !== "id,text" ||
      typeof translation.id !== "string" ||
      !translation.id ||
      typeof translation.text !== "string" ||
      !translation.text.trim()
    )
      throw new Error("INVALID_PROVIDER_PROGRESS");
    return { id: translation.id, text: translation.text };
  });
  if (translations.length === 0) throw new Error("INVALID_PROVIDER_PROGRESS");
  if (
    record.providerRequestId !== undefined &&
    (typeof record.providerRequestId !== "string" ||
      !/^[\x20-\x7E]{1,256}$/.test(record.providerRequestId))
  )
    throw new Error("INVALID_PROVIDER_PROGRESS");
  let usage: TranslationBatchProgress["usage"];
  if (record.usage !== undefined) {
    if (!record.usage || typeof record.usage !== "object" || Array.isArray(record.usage))
      throw new Error("INVALID_PROVIDER_PROGRESS");
    const rawUsage = record.usage as Record<string, unknown>;
    if (Object.keys(rawUsage).some((key) => !["input", "output", "characters"].includes(key)))
      throw new Error("INVALID_PROVIDER_PROGRESS");
    for (const amount of Object.values(rawUsage))
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0)
        throw new Error("INVALID_PROVIDER_PROGRESS");
    usage = {
      ...(typeof rawUsage.input === "number" ? { input: rawUsage.input } : {}),
      ...(typeof rawUsage.output === "number" ? { output: rawUsage.output } : {}),
      ...(typeof rawUsage.characters === "number" ? { characters: rawUsage.characters } : {}),
    };
  }
  return {
    translations,
    ...(typeof record.providerRequestId === "string"
      ? { providerRequestId: record.providerRequestId }
      : {}),
    ...(usage ? { usage } : {}),
  };
}

export function parseSupportOpenRequest(value: unknown): RpcEnvelope<Record<string, never>> {
  const message = parseEnvelope(value);
  if (!exactKeys(message.payload as Record<string, unknown>, []))
    throw new Error("INVALID_MESSAGE");
  return { ...message, payload: {} };
}

export function parseEnvelope(value: unknown): RpcEnvelope {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).sort().join(",") !== "payload,requestId,revision" ||
    typeof record.requestId !== "string" ||
    !/^[A-Za-z0-9_.-]{1,128}$/.test(record.requestId) ||
    !Number.isInteger(record.revision) ||
    (record.revision as number) < 1 ||
    !record.payload ||
    typeof record.payload !== "object" ||
    Array.isArray(record.payload)
  ) {
    throw new Error("INVALID_MESSAGE");
  }
  return record as unknown as RpcEnvelope;
}

export interface ProviderDraftSourceProfile {
  profileId: string;
  profileRevision: number;
  endpointFingerprint: string;
}

export type ProviderDraftCredential = { source: "saved" } | { source: "none" };

export interface ProviderTestRequestPayload {
  drawerId: string;
  draftRevision: number;
  kind: "openai" | "claude" | "deepseek" | "ollama";
  endpoint: string;
  proxyMode: "system" | "direct";
  model: string;
  sourceProfile?: ProviderDraftSourceProfile;
  credential: ProviderDraftCredential;
}

export type ProviderTestRequest = RpcEnvelope<ProviderTestRequestPayload>;

export type ProviderTestCancelRequest = RpcEnvelope<
  { testRequestId: string } | Record<string, never>
>;

export type ProviderTestResult =
  | {
      requestId: string;
      drawerId: string;
      draftRevision: number;
      ok: true;
    }
  | {
      requestId: string;
      drawerId: string;
      draftRevision: number;
      ok: false;
      category: ProviderErrorCategory;
      retryable: boolean;
      statusCode?: number;
      code?: string;
      retryAfterMs?: number;
      userAction: UserActionCode;
    };

const providerTestCategories = new Set<ProviderErrorCategory>([
  "network",
  "timeout",
  "http",
  "authentication",
  "configuration",
  "model",
  "quota",
  "refusal",
  "protocol",
  "cancelled",
]);
const providerTestCodes = new Set([
  "CREDENTIAL_REQUIRED",
  "MODEL_REQUIRED",
  "PROFILE_NOT_FOUND",
  "CREDENTIAL_CONTEXT_CHANGED",
  "REQUEST_CANCELLED",
  "PROVIDER_TEST_FAILED",
  "UNKNOWN_PROVIDER_ERROR",
  "TEST_INVALIDATED",
  "INVALID_MESSAGE",
]);
const providerTestIdentity = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_.-]{1,128}$/.test(value);

function validateDraftSourceProfile(value: unknown): void {
  if (value !== undefined) {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("INVALID_MESSAGE");
    const source = value as Record<string, unknown>;
    if (
      !exactKeys(source, ["profileId", "profileRevision", "endpointFingerprint"]) ||
      !providerTestIdentity(source.profileId) ||
      !Number.isSafeInteger(source.profileRevision) ||
      (source.profileRevision as number) < 1 ||
      typeof source.endpointFingerprint !== "string" ||
      !source.endpointFingerprint ||
      source.endpointFingerprint.length > 256
    )
      throw new Error("INVALID_MESSAGE");
  }
}

export function parseProviderTestRequest(value: unknown): ProviderTestRequest {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  if (
    !exactKeys(payload, [
      "drawerId",
      "draftRevision",
      "kind",
      "endpoint",
      "proxyMode",
      "model",
      ...(payload.sourceProfile === undefined ? [] : ["sourceProfile"]),
      "credential",
    ]) ||
    !providerTestIdentity(payload.drawerId) ||
    !Number.isSafeInteger(payload.draftRevision) ||
    (payload.draftRevision as number) < 1 ||
    !["openai", "claude", "deepseek", "ollama"].includes(String(payload.kind)) ||
    typeof payload.endpoint !== "string" ||
    !payload.endpoint.trim() ||
    (payload.proxyMode !== "system" && payload.proxyMode !== "direct") ||
    typeof payload.model !== "string" ||
    !payload.model.trim()
  )
    throw new Error("INVALID_MESSAGE");
  validateDraftSourceProfile(payload.sourceProfile);
  if (
    !payload.credential ||
    typeof payload.credential !== "object" ||
    Array.isArray(payload.credential)
  )
    throw new Error("INVALID_MESSAGE");
  const credential = payload.credential as Record<string, unknown>;
  if (
    (credential.source !== "saved" && credential.source !== "none") ||
    !exactKeys(credential, ["source"])
  )
    throw new Error("INVALID_MESSAGE");
  return envelope as ProviderTestRequest;
}

export function parseProviderTestCancelRequest(value: unknown): ProviderTestCancelRequest {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  if (
    !exactKeys(payload, payload.testRequestId === undefined ? [] : ["testRequestId"]) ||
    (payload.testRequestId !== undefined && !providerTestIdentity(payload.testRequestId))
  )
    throw new Error("INVALID_MESSAGE");
  return envelope as ProviderTestCancelRequest;
}

export function parseProviderTestResult(value: unknown): ProviderTestResult {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const result = value as Record<string, unknown>;
  if (
    !providerTestIdentity(result.requestId) ||
    !providerTestIdentity(result.drawerId) ||
    !Number.isSafeInteger(result.draftRevision) ||
    (result.draftRevision as number) < 1 ||
    typeof result.ok !== "boolean"
  )
    throw new Error("INVALID_MESSAGE");
  if (result.ok) {
    if (!exactKeys(result, ["requestId", "drawerId", "draftRevision", "ok"]))
      throw new Error("INVALID_MESSAGE");
    return result as ProviderTestResult;
  }
  const allowed = new Set([
    "requestId",
    "drawerId",
    "draftRevision",
    "ok",
    "category",
    "retryable",
    "statusCode",
    "code",
    "retryAfterMs",
    "userAction",
  ]);
  if (
    Object.keys(result).some((key) => !allowed.has(key)) ||
    !providerTestCategories.has(result.category as ProviderErrorCategory) ||
    typeof result.retryable !== "boolean" ||
    !USER_ACTIONS.includes(result.userAction as UserActionCode) ||
    (result.statusCode !== undefined &&
      (!Number.isInteger(result.statusCode) ||
        (result.statusCode as number) < 100 ||
        (result.statusCode as number) > 599)) ||
    (result.retryAfterMs !== undefined &&
      (!Number.isSafeInteger(result.retryAfterMs) || (result.retryAfterMs as number) < 0)) ||
    (result.code !== undefined &&
      (typeof result.code !== "string" || !providerTestCodes.has(result.code)))
  )
    throw new Error("INVALID_MESSAGE");
  return result as ProviderTestResult;
}

export type ProviderModelsCancelRequest = RpcEnvelope<
  { modelRequestId: string } | Record<string, never>
>;

export function parseProviderModelsCancelRequest(value: unknown): ProviderModelsCancelRequest {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  if (
    !exactKeys(payload, payload.modelRequestId === undefined ? [] : ["modelRequestId"]) ||
    (payload.modelRequestId !== undefined && !providerTestIdentity(payload.modelRequestId))
  )
    throw new Error("INVALID_MESSAGE");
  return envelope as ProviderModelsCancelRequest;
}

export interface ProviderModelsRequestPayload {
  trigger: "open" | "endpoint" | "profile" | "credential" | "manual";
  kind: "openai" | "claude" | "deepseek" | "ollama";
  endpoint: string;
  proxyMode: "system" | "direct";
  profileId?: string;
  profileRevision?: number;
  endpointFingerprint?: string;
}

export type ProviderModelsRequest = RpcEnvelope<ProviderModelsRequestPayload>;

export function parseProviderModelsRequest(value: unknown): ProviderModelsRequest {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  const allowed = new Set([
    "trigger",
    "kind",
    "endpoint",
    "proxyMode",
    "profileId",
    "profileRevision",
    "endpointFingerprint",
  ]);
  const profileFields = [payload.profileId, payload.profileRevision, payload.endpointFingerprint];
  const profileFieldCount = profileFields.filter((field) => field !== undefined).length;
  if (
    Object.keys(payload).some((key) => !allowed.has(key)) ||
    !["open", "endpoint", "profile", "credential", "manual"].includes(String(payload.trigger)) ||
    (payload.kind !== "openai" &&
      payload.kind !== "claude" &&
      payload.kind !== "deepseek" &&
      payload.kind !== "ollama") ||
    typeof payload.endpoint !== "string" ||
    !payload.endpoint ||
    (payload.proxyMode !== "system" && payload.proxyMode !== "direct") ||
    (profileFieldCount !== 0 && profileFieldCount !== 3) ||
    (payload.profileId !== undefined &&
      (typeof payload.profileId !== "string" || !payload.profileId)) ||
    (payload.profileRevision !== undefined &&
      (!Number.isInteger(payload.profileRevision) || (payload.profileRevision as number) < 1)) ||
    (payload.endpointFingerprint !== undefined &&
      (typeof payload.endpointFingerprint !== "string" || !payload.endpointFingerprint))
  )
    throw new Error("INVALID_MESSAGE");
  return envelope as ProviderModelsRequest;
}

export type ProviderModelsResult =
  | { requestId: string; ok: true; contextKey: string; models: string[] }
  | {
      requestId: string;
      ok: false;
      contextKey: string;
      category: string;
      retryable: boolean;
      statusCode?: number;
      code?: string;
      retryAfterMs?: number;
      userAction: string;
    };

export function parseProviderModelsResult(value: unknown): ProviderModelsResult {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  const commonValid =
    typeof record.requestId === "string" &&
    /^[A-Za-z0-9_.-]{1,128}$/.test(record.requestId) &&
    typeof record.ok === "boolean" &&
    typeof record.contextKey === "string" &&
    Boolean(record.contextKey);
  if (!commonValid) throw new Error("INVALID_MESSAGE");
  if (record.ok) {
    if (
      Object.keys(record).sort().join(",") !== "contextKey,models,ok,requestId" ||
      !Array.isArray(record.models) ||
      record.models.some((model) => typeof model !== "string" || !model.trim())
    )
      throw new Error("INVALID_MESSAGE");
    return record as ProviderModelsResult;
  }
  const allowed = new Set([
    "requestId",
    "ok",
    "contextKey",
    "category",
    "retryable",
    "statusCode",
    "code",
    "retryAfterMs",
    "userAction",
  ]);
  if (
    Object.keys(record).some((key) => !allowed.has(key)) ||
    typeof record.category !== "string" ||
    typeof record.retryable !== "boolean" ||
    typeof record.userAction !== "string" ||
    (record.statusCode !== undefined && !Number.isInteger(record.statusCode)) ||
    (record.retryAfterMs !== undefined &&
      (!Number.isInteger(record.retryAfterMs) || (record.retryAfterMs as number) < 0)) ||
    (record.code !== undefined &&
      (typeof record.code !== "string" || !/^[A-Za-z0-9_.:-]{1,128}$/.test(record.code)))
  )
    throw new Error("INVALID_MESSAGE");
  return record as ProviderModelsResult;
}

export function sanitizedProfileView<
  T extends {
    profileId: string;
    revision: number;
    displayName: string;
    kind: "openai" | "claude" | "deepseek" | "ollama";
    endpoint: string;
    endpointFingerprint: string;
    proxyMode?: "system" | "direct";
    model?: string;
    credentialConfigured?: boolean;
    modelCatalog?: { contextKey: string; models: string[] };
  },
>(
  profile: T,
): {
  profileId: string;
  revision: number;
  displayName: string;
  kind: "openai" | "claude" | "deepseek" | "ollama";
  endpoint: string;
  endpointFingerprint: string;
  proxyMode: "system" | "direct";
  model?: string;
  credentialConfigured: boolean;
  modelCatalog?: { contextKey: string; models: string[] };
} {
  return {
    profileId: profile.profileId,
    revision: profile.revision,
    displayName: profile.displayName,
    kind: profile.kind,
    endpoint: profile.endpoint,
    endpointFingerprint: profile.endpointFingerprint,
    proxyMode: profile.proxyMode ?? "system",
    ...(profile.model === undefined ? {} : { model: profile.model }),
    credentialConfigured: profile.credentialConfigured === true,
    ...(profile.modelCatalog
      ? {
          modelCatalog: {
            contextKey: profile.modelCatalog.contextKey,
            models: [...profile.modelCatalog.models],
          },
        }
      : {}),
  };
}

function parseActivationReference(value: unknown): ActivationReference | null {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (
    !exactKeys(record, [
      "profileId",
      "profileRevision",
      "kind",
      "endpointFingerprint",
      "credentialConfigured",
    ]) ||
    !opaqueIdentity(record.profileId) ||
    !Number.isSafeInteger(record.profileRevision) ||
    (record.profileRevision as number) < 1 ||
    !["openai", "claude", "deepseek", "ollama"].includes(String(record.kind)) ||
    !opaqueIdentity(record.endpointFingerprint) ||
    typeof record.credentialConfigured !== "boolean"
  )
    throw new Error("INVALID_MESSAGE");
  return record as unknown as ActivationReference;
}

function parseAuthorityProfile(value: unknown): AuthorityProfile {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  const allowed = new Set([
    "profileId",
    "revision",
    "displayName",
    "kind",
    "endpoint",
    "endpointFingerprint",
    "proxyMode",
    "model",
    "credentialConfigured",
    "modelCatalog",
  ]);
  if (
    Object.keys(record).some((key) => !allowed.has(key)) ||
    !opaqueIdentity(record.profileId) ||
    !Number.isSafeInteger(record.revision) ||
    (record.revision as number) < 1 ||
    typeof record.displayName !== "string" ||
    !record.displayName.trim() ||
    !["openai", "claude", "deepseek", "ollama"].includes(String(record.kind)) ||
    typeof record.endpoint !== "string" ||
    !record.endpoint ||
    !opaqueIdentity(record.endpointFingerprint) ||
    (record.proxyMode !== "system" && record.proxyMode !== "direct") ||
    (record.model !== undefined && (typeof record.model !== "string" || !record.model.trim())) ||
    typeof record.credentialConfigured !== "boolean"
  )
    throw new Error("INVALID_MESSAGE");
  if (record.modelCatalog !== undefined) {
    if (
      !record.modelCatalog ||
      typeof record.modelCatalog !== "object" ||
      Array.isArray(record.modelCatalog)
    )
      throw new Error("INVALID_MESSAGE");
    const catalog = record.modelCatalog as Record<string, unknown>;
    if (
      !exactKeys(catalog, ["contextKey", "models"]) ||
      !opaqueIdentity(catalog.contextKey) ||
      !Array.isArray(catalog.models) ||
      catalog.models.some((model) => typeof model !== "string" || !model.trim())
    )
      throw new Error("INVALID_MESSAGE");
  }
  return record as unknown as AuthorityProfile;
}

export function parseProfileActivationGet(value: unknown): RpcEnvelope<Record<string, never>> {
  const envelope = parseEnvelope(value);
  if (!exactKeys(envelope.payload as Record<string, unknown>, []))
    throw new Error("INVALID_MESSAGE");
  return envelope as RpcEnvelope<Record<string, never>>;
}

export function parseProfileActivationSet(value: unknown): RpcEnvelope<{
  authorityId: string;
  profileId: string;
  profileRevision: number;
  endpointFingerprint: string;
  enabled: boolean;
}> {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  if (
    !exactKeys(payload, [
      "authorityId",
      "profileId",
      "profileRevision",
      "endpointFingerprint",
      "enabled",
    ]) ||
    !opaqueIdentity(payload.authorityId) ||
    !opaqueIdentity(payload.profileId) ||
    !Number.isSafeInteger(payload.profileRevision) ||
    (payload.profileRevision as number) < 1 ||
    !opaqueIdentity(payload.endpointFingerprint) ||
    typeof payload.enabled !== "boolean"
  )
    throw new Error("INVALID_MESSAGE");
  return envelope as RpcEnvelope<{
    authorityId: string;
    profileId: string;
    profileRevision: number;
    endpointFingerprint: string;
    enabled: boolean;
  }>;
}

export function parseProfileActivationState(value: unknown): AuthoritySnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  if (
    !exactKeys(record, [
      "authorityId",
      "stateVersion",
      "ready",
      "activationGeneration",
      "activation",
      "profiles",
    ]) ||
    !opaqueIdentity(record.authorityId) ||
    !nonNegativeInteger(record.stateVersion) ||
    typeof record.ready !== "boolean" ||
    !nonNegativeInteger(record.activationGeneration) ||
    !Array.isArray(record.profiles)
  )
    throw new Error("INVALID_MESSAGE");
  const profiles = record.profiles.map(parseAuthorityProfile);
  const identities = new Set(profiles.map((profile) => profile.profileId));
  if (identities.size !== profiles.length) throw new Error("INVALID_MESSAGE");
  const activation = parseActivationReference(record.activation);
  if (activation) {
    const profile = profiles.find((candidate) => candidate.profileId === activation.profileId);
    if (
      !profile ||
      profile.revision !== activation.profileRevision ||
      profile.kind !== activation.kind ||
      profile.endpointFingerprint !== activation.endpointFingerprint ||
      profile.credentialConfigured !== activation.credentialConfigured
    )
      throw new Error("INVALID_MESSAGE");
  }
  return { ...record, profiles, activation } as unknown as AuthoritySnapshot;
}

export function parseProfileActivationResult(value: unknown): ProfileActivationResult {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_MESSAGE");
  const record = value as Record<string, unknown>;
  const allowed = new Set(["requestId", "outcome", "authority", "error"]);
  if (
    Object.keys(record).some((key) => !allowed.has(key)) ||
    !opaqueIdentity(record.requestId) ||
    !["changed", "unchanged", "failed", "pending"].includes(String(record.outcome))
  )
    throw new Error("INVALID_MESSAGE");
  const authority = parseProfileActivationState(record.authority);
  if (record.outcome === "failed") {
    if (!record.error || typeof record.error !== "object" || Array.isArray(record.error))
      throw new Error("INVALID_MESSAGE");
    const error = record.error as Record<string, unknown>;
    if (
      !exactKeys(error, ["code", "userAction"]) ||
      !opaqueIdentity(error.code) ||
      !opaqueIdentity(error.userAction)
    )
      throw new Error("INVALID_MESSAGE");
  } else if (record.error !== undefined) {
    throw new Error("INVALID_MESSAGE");
  }
  return { ...record, authority } as unknown as ProfileActivationResult;
}

export function parseProfileDeleteRequest(value: unknown): RpcEnvelope<{
  profileId: string;
  expectedRevision: number;
  displayName: string;
}> {
  const envelope = parseEnvelope(value);
  const payload = envelope.payload as Record<string, unknown>;
  if (
    !exactKeys(payload, ["profileId", "expectedRevision", "displayName"]) ||
    !opaqueIdentity(payload.profileId) ||
    !Number.isSafeInteger(payload.expectedRevision) ||
    (payload.expectedRevision as number) < 1 ||
    typeof payload.displayName !== "string" ||
    !payload.displayName.trim() ||
    payload.displayName.length > 256
  )
    throw new Error("INVALID_MESSAGE");
  return envelope as RpcEnvelope<{
    profileId: string;
    expectedRevision: number;
    displayName: string;
  }>;
}

export function parseProfileSelection(value: unknown): {
  profileId: string;
  revision: number;
  endpointFingerprint: string;
} {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_SELECTION");
  const input = value as Record<string, unknown>;
  if (
    typeof input.profileId !== "string" ||
    !Number.isInteger(input.revision) ||
    (input.revision as number) < 1 ||
    typeof input.endpointFingerprint !== "string" ||
    !input.endpointFingerprint
  ) {
    throw new Error("INVALID_SELECTION");
  }
  return {
    profileId: input.profileId,
    revision: input.revision as number,
    endpointFingerprint: input.endpointFingerprint,
  };
}

export {
  parseCredentialOpen,
  parseCredentialOffer,
  parseCredentialEnvelope,
  parseCredentialHandshake,
} from "../../shared/credential-protocol.js";
export type {
  CredentialChannelOpen,
  CredentialChannelOffer,
  CredentialEnvelope,
  CredentialHandshake,
} from "../../shared/credential-protocol.js";

export function parseProfileSaveRequest(raw: unknown, stage: "prepare" | "commit") {
  const message = parseEnvelope(raw);
  const record = credentialRecord(
    message.payload,
    stage === "prepare"
      ? ["sidebarInstanceId", "drawerId", "input"]
      : ["sidebarInstanceId", "drawerId", "reservationId", "frame"],
  );
  credentialAssert(
    credentialIdentity(message.requestId) &&
      credentialIdentity(record.sidebarInstanceId) &&
      credentialIdentity(record.drawerId),
  );
  const owner = {
    sidebarInstanceId: record.sidebarInstanceId as string,
    drawerId: record.drawerId as string,
  };
  if (stage === "prepare") {
    const input = credentialRecord(
      record.input,
      ["displayName", "kind", "endpoint", "model", "proxyMode"],
      ["profileId", "expectedRevision"],
    );
    credentialAssert(
      typeof input.displayName === "string" &&
        input.displayName.length <= 128 &&
        ["openai", "claude", "deepseek", "ollama"].includes(String(input.kind)) &&
        typeof input.endpoint === "string" &&
        input.endpoint.length <= 8192 &&
        typeof input.model === "string" &&
        input.model.length <= 1024 &&
        ["system", "direct"].includes(String(input.proxyMode)) &&
        ((input.profileId === undefined && input.expectedRevision === undefined) ||
          (credentialIdentity(input.profileId) && credentialInteger(input.expectedRevision, 1))),
    );
    return { ...message, payload: { ...owner, input: input as unknown as SaveProfileInput } };
  }
  credentialAssert(credentialIdentity(record.reservationId));
  const frame = parseCredentialEnvelope(record.frame);
  credentialAssert(
    frame.context.requestId === message.requestId && frame.context.purpose === "save-profile",
  );
  return {
    ...message,
    payload: {
      ...owner,
      reservationId: record.reservationId as string,
      frame: frame as CredentialEnvelope,
    },
  };
}

import { canonicalUiLocale, isUiLocale } from "../../shared/localization/locales.js";
import type {
  HostUiContext,
  HostUiSample,
  UiSampleFailure,
} from "../../shared/localization/types.js";
import {
  hostVersionParts,
  supportsHostUiLanguage,
  validHostLocalization,
} from "../adapters/iina/host-ui-context.js";

const UI_SAMPLE_FAILURES: readonly UiSampleFailure[] = [
  "legacyHost",
  "unknownVersion",
  "unavailable",
  "readFailed",
  "emptyResult",
  "invalidResult",
];

function languageRecord(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).sort().join(",") !== [...keys].sort().join(",")
  )
    throw new Error("INVALID_UI_LANGUAGE_MESSAGE");
  return value as Record<string, unknown>;
}

function languageIdentity(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
}

export function parseHostUiSample(value: unknown): HostUiSample {
  const v = languageRecord(value, ["hostVersion", "preferredLocalization", "failure"]);
  if (v.hostVersion !== null && !hostVersionParts(v.hostVersion))
    throw new Error("INVALID_UI_LANGUAGE_SAMPLE");
  if (v.preferredLocalization !== null && !validHostLocalization(v.preferredLocalization))
    throw new Error("INVALID_UI_LANGUAGE_SAMPLE");
  if (v.failure !== null && !UI_SAMPLE_FAILURES.includes(v.failure as UiSampleFailure))
    throw new Error("INVALID_UI_LANGUAGE_SAMPLE");
  if (v.failure === "unknownVersion") {
    if (v.hostVersion !== null || v.preferredLocalization !== null)
      throw new Error("INVALID_UI_LANGUAGE_SAMPLE");
  } else {
    if (typeof v.hostVersion !== "string") throw new Error("INVALID_UI_LANGUAGE_SAMPLE");
    if (
      v.failure === "legacyHost"
        ? supportsHostUiLanguage(v.hostVersion)
        : !supportsHostUiLanguage(v.hostVersion)
    )
      throw new Error("INVALID_UI_LANGUAGE_SAMPLE");
    if (v.failure === null ? v.preferredLocalization === null : v.preferredLocalization !== null)
      throw new Error("INVALID_UI_LANGUAGE_SAMPLE");
  }
  return {
    hostVersion: v.hostVersion as string | null,
    preferredLocalization: v.preferredLocalization as string | null,
    failure: v.failure as UiSampleFailure | null,
  };
}

export function parseHostUiContext(value: unknown): HostUiContext {
  const v = languageRecord(value, [
    "authorityId",
    "locale",
    "direction",
    "hostVersion",
    "hostLocalization",
    "fallbackReason",
  ]);
  if (
    !languageIdentity(v.authorityId) ||
    !isUiLocale(v.locale) ||
    v.direction !== (v.locale === "he" ? "rtl" : "ltr")
  )
    throw new Error("INVALID_UI_LANGUAGE_CONTEXT");
  const unsupported = v.fallbackReason === "unsupportedLocale";
  parseHostUiSample({
    hostVersion: v.hostVersion,
    preferredLocalization: v.hostLocalization,
    failure: unsupported ? null : v.fallbackReason,
  });
  if (
    (v.fallbackReason === null && canonicalUiLocale(v.hostLocalization) !== v.locale) ||
    (unsupported && canonicalUiLocale(v.hostLocalization) !== null)
  )
    throw new Error("INVALID_UI_LANGUAGE_CONTEXT");
  if (v.fallbackReason !== null && v.locale !== "en")
    throw new Error("INVALID_UI_LANGUAGE_CONTEXT");
  return { ...v } as unknown as HostUiContext;
}

export function parseUiLanguageGet(value: unknown): { requestId: string; sample: HostUiSample } {
  const v = languageRecord(value, ["requestId", "sample"]);
  if (!languageIdentity(v.requestId)) throw new Error("INVALID_UI_LANGUAGE_MESSAGE");
  return { requestId: v.requestId, sample: parseHostUiSample(v.sample) };
}

export function parseUiLanguageState(value: unknown): {
  requestId: string;
  context: HostUiContext;
} {
  const v = languageRecord(value, ["requestId", "context"]);
  if (!languageIdentity(v.requestId)) throw new Error("INVALID_UI_LANGUAGE_MESSAGE");
  return { requestId: v.requestId, context: parseHostUiContext(v.context) };
}

export function parseSidebarStateUpdate(
  value: unknown,
): Record<string, unknown> & { uiLanguage: HostUiContext } {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new Error("INVALID_SIDEBAR_STATE");
  const v = value as Record<string, unknown>;
  const fields = [
    "uiLanguage",
    "status",
    "cacheSize",
    "providerError",
    "source",
    "sourceIssue",
    "sourcePreparation",
    "targetLanguage",
    "targetLanguageRevision",
    "targetLanguages",
    "overlayPosition",
    "subtitleStyle",
    "profileListPhase",
    "profiles",
    "profileAuthority",
    "selection",
    "languageSavePending",
  ];
  if (Object.keys(v).some((key) => !fields.includes(key))) throw new Error("INVALID_SIDEBAR_STATE");
  for (const field of ["cacheSize", "targetLanguageRevision"] as const)
    if (v[field] !== undefined && typeof v[field] !== "number")
      throw new Error("INVALID_SIDEBAR_STATE");
  if (
    (v.profiles !== undefined && !Array.isArray(v.profiles)) ||
    (v.targetLanguages !== undefined && !Array.isArray(v.targetLanguages)) ||
    (v.targetLanguage !== undefined && typeof v.targetLanguage !== "string") ||
    (v.profileListPhase !== undefined &&
      v.profileListPhase !== "initializing" &&
      v.profileListPhase !== "settled") ||
    (v.status !== undefined && typeof v.status !== "string")
  )
    throw new Error("INVALID_SIDEBAR_STATE");
  const uiLanguage = parseHostUiContext(v.uiLanguage);
  const authority = v.profileAuthority as { authorityId?: unknown } | undefined;
  if (authority && authority.authorityId !== uiLanguage.authorityId)
    throw new Error("INVALID_SIDEBAR_AUTHORITY");
  return { ...v, uiLanguage };
}
