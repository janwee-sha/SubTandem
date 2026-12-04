import { sampleHostUiContext } from "./adapters/iina/host-ui-context.js";
import { parseUiLanguageState, parseSupportOpenRequest } from "./domain/messages.js";
import { supportPageUrl } from "../shared/support.js";
import type { HostUiContext } from "../shared/localization/types.js";
import { installCredentialMainRelay } from "./adapters/iina/sidebar-rpc.js";
import { PlaybackController } from "./app/controller.js";
import { GlobalProviderClient } from "./adapters/iina/global-provider-client.js";
import { finitePosition } from "./adapters/iina/runtime.js";
import {
  SubtitleExtractorClient,
  SubtitleExtractorError,
  SubtitleExtractorProcess,
  SubtitleExtractorSupervisor,
  discoverSubtitleExtractorExecutable,
} from "./adapters/iina/subtitle-extractor.js";
import {
  classifySubtitleSelection,
  IinaSubtitleSourcePort,
  readSelectedSubtitle,
  type SubtitleSelectionSnapshot,
  type SubtitleSourcePort,
} from "./adapters/iina/subtitle-source.js";
import {
  IinaFileRpcBridge,
  IinaProcessLauncher,
  IinaReadyFileStore,
} from "./adapters/iina/provider-transport.js";
import { WebViewTranslationOverlay } from "./adapters/iina/webview-translation-overlay.js";
import { SubtitlePreparationCoordinator } from "./app/subtitle-preparation.js";
import { EpochBootstrapGate } from "./app/epoch-bootstrap-gate.js";
import {
  parseProviderModelsRequest,
  parseProviderModelsCancelRequest,
  parseProviderModelsResult,
  parseProviderTestCancelRequest,
  parseProviderTestRequest,
  parseProviderTestResult,
  parseProfileActivationResult,
  parseProfileActivationSet,
  parseProfileActivationState,
  parseProfileDeleteRequest,
  parseRetrySubtitlePreparation,
  parseLanguageOperationError,
  parseOverlayPositionPreview,
  parseOverlayPositionSave,
  parseOverlayPositionSaveResult,
  parseOverlayPositionState,
  parseSubtitleStyleEdit,
  parseSubtitleStyleGet,
  parseSubtitleStylePickerOpen,
  parseSubtitleStylePickerResult,
  parseSubtitleStyleSaveResult,
  parseSubtitleStyleState,
  parseTargetLanguageSave,
  parseTargetLanguageSaved,
} from "./domain/messages.js";
import { ModelCatalogSync, modelCatalogContextToken } from "./adapters/iina/model-catalog-sync.js";
import { TARGET_LANGUAGES } from "./domain/target-languages.js";
import { TargetLanguagePreferences } from "./adapters/iina/target-language-preferences.js";
import { TargetLanguageSession } from "./app/target-language-session.js";
import { OverlayPositionFollower } from "./adapters/iina/overlay-position-sync.js";
import { SubtitleStyleFollower } from "./adapters/iina/subtitle-style-sync.js";
import {
  DEFAULT_SUBTITLE_TEXT_STYLE,
  withSubtitleStyleField,
  type SubtitleTextStyle,
} from "./domain/subtitle-style.js";
import { OverlayRegionRuntime } from "./adapters/iina/overlay-region-runtime.js";
import { SidebarMessageBuffer } from "./adapters/iina/sidebar-message-buffer.js";
import { ProfileActivationSync } from "./adapters/iina/profile-activation-sync.js";
import { TranslationEnabledPreferences } from "./adapters/iina/translation-enabled-preferences.js";
import { hostClock, hostTimers, type HostTimeout } from "./adapters/iina/host-timers.js";
import {
  createMailboxPlayerId,
  IinaGlobalMailboxFileStore,
  MainGlobalMailbox,
} from "./adapters/iina/global-mailbox.js";
import {
  acceptVersionedProfileListResult,
  bindProfileAuthority,
  beginProfileListRequest,
  createProfileListSyncState,
} from "./adapters/iina/profile-list-sync.js";
import type {
  PreparedSubtitleSource,
  SourcePreparationView,
  SubtitleTrackIdentity,
} from "./subtitles/types.js";
import type { AuthorityProfile } from "./domain/types.js";

interface MainRuntime {
  console: IINA.API.Console;
  core: IINA.API.Core;
  event: IINA.API.Event;
  global?: { postMessage(name: string, data: unknown): void };
  file: IINA.API.File;
  mpv: IINA.API.MPV;
  overlay: IINA.API.Overlay;
  preferences: IINA.API.Preferences;
  sidebar: IINA.API.SidebarView;
  utils: IINA.API.Utils;
}

interface MainSubtitleSourcePort extends SubtitleSourcePort {
  selectionSnapshot(): SubtitleSelectionSnapshot | null;
}

interface MainPlayerDependencies {
  createSourcePort?: (mediaEpoch: () => number) => MainSubtitleSourcePort;
  createPreparationCoordinator?: (
    readResult: (resultId: string) => Uint8Array | null,
  ) => Promise<SubtitlePreparationCoordinator>;
}

function wirePlayer(hostRuntime: MainRuntime, playerId: string): PlaybackController {
  const dependencies =
    ((hostRuntime as unknown as Record<PropertyKey, unknown>)[
      Symbol.for("subtandem.main-player-dependencies")
    ] as MainPlayerDependencies | undefined) ?? {};
  const globalMailbox = new MainGlobalMailbox(
    new IinaGlobalMailboxFileStore(hostRuntime.file),
    playerId,
    { onError: (code) => hostRuntime.console.log(code) },
  );
  const runtime = {
    console: hostRuntime.console,
    core: hostRuntime.core,
    event: hostRuntime.event,
    file: hostRuntime.file,
    global: globalMailbox,
    mpv: hostRuntime.mpv,
    overlay: hostRuntime.overlay,
    preferences: hostRuntime.preferences,
    sidebar: hostRuntime.sidebar,
    utils: hostRuntime.utils,
  };
  const hostUiSample = sampleHostUiContext(runtime);
  let uiLanguage: HostUiContext | null = null;
  let uiLanguageRequestId: string | null = null;
  let uiLanguageRequestedAt = 0;
  let uiLanguageSequence = 0;
  const requestUiLanguage = (): void => {
    if (uiLanguage || (uiLanguageRequestId && Date.now() - uiLanguageRequestedAt < 30_000)) return;
    uiLanguageRequestId = `ui-language.${playerId}.${++uiLanguageSequence}`;
    uiLanguageRequestedAt = Date.now();
    runtime.global.postMessage("ui-language:get", {
      requestId: uiLanguageRequestId,
      sample: hostUiSample,
    });
  };
  const provider = new GlobalProviderClient(runtime.global);
  let mediaEpoch = 0;
  const sourcePort =
    dependencies.createSourcePort?.(() => mediaEpoch) ??
    new IinaSubtitleSourcePort(
      runtime.core.subtitle,
      runtime.file,
      runtime.core,
      runtime.mpv,
      playerId,
      () => mediaEpoch,
    );
  const translationOverlay = new WebViewTranslationOverlay(
    runtime.overlay,
    runtime.event,
    (message) => runtime.console.log(message),
    () => {
      hostClock.pulse();
      hostRuntime.global?.postMessage("runtime:tick", {});
    },
  );
  const overlayRegion = new OverlayRegionRuntime(runtime.mpv, runtime.core.window.fullscreen);
  const overlayPosition = new OverlayPositionFollower();
  const subtitleStyle = new SubtitleStyleFollower();
  const restoredTarget = new TargetLanguagePreferences(runtime.preferences).read();
  const targetLanguageSession = new TargetLanguageSession(restoredTarget.targetLanguage);
  let selectedSourceTrackId: number | null = null;
  let selectedSourceContentHash: string | null = null;
  let sourceSelectionTimer: HostTimeout | null = null;
  let sourceReloadAttempt = 0;
  let preparation: SubtitlePreparationCoordinator | null = null;
  const preparationBootstrap = new EpochBootstrapGate<SubtitlePreparationCoordinator>();
  let preparationView: SourcePreparationView | null = null;
  let embeddedPreparationKey: string | null = null;
  const controller = new PlaybackController({
    playerId,
    provider,
    overlay: translationOverlay,
    targetLanguage: targetLanguageSession.snapshot.targetLanguage,
    requiresProviderSelection: true,
    translationLog: (message) => runtime.console.log(message),
  });
  const translationEnabledPreferences = new TranslationEnabledPreferences(runtime.preferences);
  controller.setEnabled(translationEnabledPreferences.read());
  let currentSelection: {
    profileId: string;
    revision: number;
    endpointFingerprint: string;
    kind: "openai" | "claude" | "deepseek" | "ollama";
    authorityId: string;
    activationGeneration: number;
  } | null = null;
  let sidebarState: Record<string, unknown> = {
    status: controller.status,
    cacheSize: controller.cacheSize,
    providerError: controller.providerError,
    source: null,
    sourceIssue: null,
    sourcePreparation: null,
    targetLanguage: targetLanguageSession.snapshot.targetLanguage,
    targetLanguageRevision: targetLanguageSession.snapshot.revision,
    targetLanguages: TARGET_LANGUAGES,
    overlayPosition: overlayPosition.snapshot,
    subtitleStyle: subtitleStyle.snapshot,
    profileListPhase: "initializing",
  };
  const sidebarMessages = new SidebarMessageBuffer();
  let profileListState = createProfileListSyncState<AuthorityProfile>();
  let profileListRequestTimer: HostTimeout | null = null;
  const activationGetRequestId = `profile-activation.init.${playerId}`;
  const profileActivationSync = new ProfileActivationSync(activationGetRequestId);
  let profileInitializationTimer: HostTimeout | null = null;
  let activationGetSequence = 0;
  const modelCatalogSync = new ModelCatalogSync();

  const effectiveSubtitleStyle = (): SubtitleTextStyle => {
    const state = subtitleStyle.snapshot;
    if (!state) return { ...DEFAULT_SUBTITLE_TEXT_STYLE };
    return {
      ...state.liveStyle,
      fontFamily: state.fontResolution.effectiveFamily,
    };
  };

  const updateSidebarState = (patch: Record<string, unknown> = {}): void => {
    sidebarState = {
      ...sidebarState,
      status: controller.status,
      cacheSize: controller.cacheSize,
      providerError: controller.providerError,
      sourcePreparation: preparationView,
      targetLanguage: targetLanguageSession.snapshot.targetLanguage,
      targetLanguageRevision: targetLanguageSession.snapshot.revision,
      targetLanguages: TARGET_LANGUAGES,
      overlayPosition: overlayPosition.snapshot,
      subtitleStyle: subtitleStyle.snapshot,
      ...(uiLanguage ? { uiLanguage } : {}),
      ...patch,
    };
  };

  const queueSidebarMessage = (name: string, data: unknown): void => {
    sidebarMessages.enqueue(name, data);
  };

  const requestProfiles = (): void => {
    beginProfileInitialization();
    const request = beginProfileListRequest(profileListState, playerId);
    profileListState = request.state;
    runtime.global.postMessage("profiles:list", {
      requestId: request.requestId,
      revision: 1,
      payload: {},
    });
  };

  const scheduleProfileRequest = (): void => {
    if (profileListRequestTimer !== null) return;
    profileListRequestTimer = hostTimers.setTimeout(() => {
      profileListRequestTimer = null;
      requestProfiles();
    }, 0);
  };

  const requestProfileActivation = (): void => {
    beginProfileInitialization();
    const requestId =
      activationGetSequence++ === 0
        ? activationGetRequestId
        : `${activationGetRequestId}.${activationGetSequence}`;
    profileActivationSync.associateGet(requestId);
    runtime.global.postMessage("profile-activation:get", {
      requestId,
      revision: 1,
      payload: {},
    });
  };

  const beginProfileInitialization = (): void => {
    if (profileActivationSync.profileListPhase === "settled" || profileInitializationTimer) return;
    const deadlineMs = profileActivationSync.beginInitialization();
    profileInitializationTimer = hostTimers.setTimeout(
      () => {
        profileInitializationTimer = null;
        if (!profileActivationSync.enterFallback()) return;
        currentSelection = null;
        controller.clearProviderSelection();
        profileListState = { ...profileListState, profiles: [], profileListPhase: "settled" };
        updateSidebarState({ profiles: [], profileListPhase: "settled", selection: null });
        flushSidebar();
      },
      Math.max(0, deadlineMs - Date.now()),
    );
  };

  const applyProfileAuthority = (
    authority: ReturnType<typeof parseProfileActivationState>,
    correlatedRequestId?: string,
  ): boolean => {
    if (!profileActivationSync.accept(authority, correlatedRequestId)) return false;
    profileInitializationTimer?.cancel();
    profileInitializationTimer = null;
    const confirmed = {
      ...profileActivationSync.snapshot!,
      activation: profileActivationSync.effectiveActivation,
    };
    if (uiLanguage && uiLanguage.authorityId !== confirmed.authorityId) {
      runtime.global.postMessage("subtitle-style:picker-cancel", {
        requestId: `subtitle-style.authority.${playerId}`,
        revision: 1,
        payload: {},
      });
      uiLanguage = null;
      uiLanguageRequestId = null;
      delete sidebarState.uiLanguage;
      sidebarMessages.drain();
      requestUiLanguage();
    }
    profileListState = bindProfileAuthority(
      profileListState,
      confirmed.authorityId,
      confirmed.stateVersion,
      confirmed.profiles,
    );
    const activation = confirmed.ready ? confirmed.activation : null;
    if (activation) {
      const changed =
        !currentSelection ||
        currentSelection.authorityId !== confirmed.authorityId ||
        currentSelection.activationGeneration !== confirmed.activationGeneration ||
        currentSelection.profileId !== activation.profileId ||
        currentSelection.revision !== activation.profileRevision ||
        currentSelection.endpointFingerprint !== activation.endpointFingerprint;
      currentSelection = {
        profileId: activation.profileId,
        revision: activation.profileRevision,
        endpointFingerprint: activation.endpointFingerprint,
        kind: activation.kind,
        authorityId: confirmed.authorityId,
        activationGeneration: confirmed.activationGeneration,
      };
      if (changed) controller.setProviderSelection(currentSelection);
    } else if (currentSelection) {
      currentSelection = null;
      controller.clearProviderSelection();
    }
    updateSidebarState({
      profileAuthority: confirmed,
      profiles: profileListState.profiles,
      profileListPhase: "settled",
      selection: currentSelection,
    });
    queueSidebarMessage("profile-activation:state", confirmed);
    return true;
  };

  const requestOverlayPosition = (): void => {
    runtime.global.postMessage("overlay-position:get", {
      requestId: `overlay-position.init.${playerId}`,
      revision: 1,
      payload: {},
    });
  };

  const requestSubtitleStyle = (): void => {
    runtime.global.postMessage("subtitle-style:get", {
      requestId: `subtitle-style.init.${playerId}`,
      revision: 1,
      payload: {},
    });
  };

  const flushSidebarMessages = (): void => {
    if (!uiLanguage) return;
    for (const message of sidebarMessages.drain()) {
      runtime.sidebar.postMessage(message.name, message.data);
    }
  };

  const flushSidebar = (): void => {
    if (!uiLanguage) return;
    runtime.sidebar.postMessage("state:update", sidebarState);
    flushSidebarMessages();
  };

  const invalidatePreparation = (): void => {
    preparation?.invalidate("invalidated");
    preparationView = null;
    embeddedPreparationKey = null;
  };

  const sourceLoadingAllowed = (): boolean => controller.session.enabled;

  const suspendSourceLoading = (): void => {
    sourceSelectionTimer?.cancel();
    sourceSelectionTimer = null;
    sourceReloadAttempt = 0;
    invalidatePreparation();
    selectedSourceTrackId = null;
    selectedSourceContentHash = null;
    controller.setSource(null);
    updateSidebarState({ source: null, sourceIssue: null, sourcePreparation: null });
  };

  const clearSource = (reason: string, invalidateEmbedded = true): void => {
    if (invalidateEmbedded) invalidatePreparation();
    selectedSourceTrackId = runtime.core.subtitle.id;
    selectedSourceContentHash = null;
    controller.setSource(null);
    updateSidebarState({ source: null, sourceIssue: reason, sourcePreparation: preparationView });
  };

  const preparationKey = (track: SubtitleTrackIdentity, epoch: number): string =>
    [epoch, track.trackId, track.codec, track.ffIndex ?? "", track.sourceId ?? ""].join(":");

  const coordinator = (): Promise<SubtitlePreparationCoordinator> => {
    if (preparation) return Promise.resolve(preparation);
    return preparationBootstrap.run(
      mediaEpoch,
      async () => {
        if (dependencies.createPreparationCoordinator) {
          preparation = await dependencies.createPreparationCoordinator((resultId) =>
            sourcePort.readBinary(`@tmp/subtandem-extraction/${resultId}/output.srt`),
          );
          return preparation;
        }
        const tempDirectory = runtime.utils.resolvePath("@tmp/subtandem-extraction");
        const launcher = new IinaProcessLauncher(runtime.utils);
        const files = new IinaReadyFileStore(runtime.file);
        const executable = discoverSubtitleExtractorExecutable({
          exists: (path) => runtime.file.exists(path),
          resolvePath: (path) => runtime.utils.resolvePath(path),
          list: (path) => runtime.file.list(path, { includeSubDir: false }),
          read: (path) => runtime.file.read(path) ?? null,
        });
        let extractionResultDirectory: string | null = null;
        const extractor = new SubtitleExtractorSupervisor(async () => {
          const session = await SubtitleExtractorProcess.bootstrap(
            launcher,
            files,
            { tempDirectory, fileDirectory: "@tmp/subtandem-extraction" },
            executable,
          );
          extractionResultDirectory = session.resultDirectory;
          return new SubtitleExtractorClient(
            session,
            new IinaFileRpcBridge(files, {
              helper: "extractor",
              fileDirectory: session.rpcDirectory,
              maxRequestBytes: 65_536,
              maxResponseBytes: 65_536,
              maxConcurrentRequests: 4,
            }),
          );
        });
        await extractor.health();
        preparation = new SubtitlePreparationCoordinator({
          playerId,
          extractor,
          readResult: (resultId) =>
            extractionResultDirectory
              ? sourcePort.readBinary(`${extractionResultDirectory}/${resultId}/output.srt`)
              : null,
        });
        return preparation;
      },
      () => new SubtitleExtractorError("EXTRACTOR_UNAVAILABLE"),
    );
  };

  const ownsPreparation = (key: string, epoch: number): boolean =>
    sourceLoadingAllowed() && mediaEpoch === epoch && embeddedPreparationKey === key;

  const acceptPrepared = (
    key: string,
    epoch: number,
    prepared: PreparedSubtitleSource | null,
  ): void => {
    if (!ownsPreparation(key, epoch)) return;
    preparationView = preparation?.view ?? null;
    if (!prepared) {
      updateSidebarState({ sourcePreparation: preparationView });
      return;
    }
    const currentSnapshot = sourcePort.selectionSnapshot();
    const current = currentSnapshot ? classifySubtitleSelection(currentSnapshot) : null;
    if (
      current?.kind !== "embedded" ||
      preparationKey(current.track, current.media.mediaEpoch) !== key
    ) {
      invalidatePreparation();
      updateSidebarState({ sourcePreparation: null });
      return;
    }
    selectedSourceContentHash = prepared.contentHash;
    controller.setSource({
      cues: prepared.cues,
      videoTitle: currentSnapshot?.videoTitle,
      contentHash: prepared.contentHash,
      format: "srt",
    });
    updateSidebarState({
      source: {
        format: prepared.displayFormat,
        cueCount: prepared.cues.length,
        warnings: [],
      },
      sourceIssue: null,
      sourcePreparation: preparationView,
    });
  };

  const loadEmbedded = (
    media: Parameters<SubtitlePreparationCoordinator["prepare"]>[0],
    track: Parameters<SubtitlePreparationCoordinator["prepare"]>[1],
  ): void => {
    if (!sourceLoadingAllowed()) {
      suspendSourceLoading();
      return;
    }
    const epoch = media.mediaEpoch;
    const key = preparationKey(track, media.mediaEpoch);
    if (
      embeddedPreparationKey === key &&
      (preparation?.view?.state === "preparing" || preparation?.view?.state === "ready")
    )
      return;
    invalidatePreparation();
    embeddedPreparationKey = key;
    selectedSourceTrackId = track.trackId;
    selectedSourceContentHash = null;
    controller.setSource(null);
    preparationView = {
      state: "preparing",
      origin: "embedded",
      ...(track.codec === "external" ? {} : { codec: track.codec }),
      canRetry: false,
      canReselect: true,
    };
    updateSidebarState({ source: null, sourceIssue: null, sourcePreparation: preparationView });
    void coordinator()
      .then((value) => (ownsPreparation(key, epoch) ? value.prepare(media, track) : null))
      .then((prepared) => acceptPrepared(key, epoch, prepared))
      .catch(() => {
        if (!ownsPreparation(key, epoch)) return;
        preparationView = {
          state: "failed",
          origin: "embedded",
          ...(track.codec === "external" ? {} : { codec: track.codec }),
          canRetry: false,
          canReselect: true,
        };
        updateSidebarState({ source: null, sourceIssue: null, sourcePreparation: preparationView });
      });
  };

  const loadSource = (commitFailure = true): boolean => {
    if (!sourceLoadingAllowed()) {
      suspendSourceLoading();
      return true;
    }
    const snapshot = sourcePort.selectionSnapshot();
    const selection = snapshot ? classifySubtitleSelection(snapshot) : null;
    if (selection?.kind === "embedded") {
      loadEmbedded(selection.media, selection.track);
      return true;
    }
    if (selection?.kind === "unsupported") {
      invalidatePreparation();
      selectedSourceTrackId = snapshot?.selectedTrackId ?? null;
      selectedSourceContentHash = null;
      preparationView = {
        state: selection.state,
        origin: "embedded",
        ...(selection.track?.codec && selection.track.codec !== "external"
          ? { codec: selection.track.codec }
          : {}),
        canRetry: false,
        canReselect: true,
      };
      controller.setSource(null);
      updateSidebarState({ source: null, sourceIssue: null, sourcePreparation: preparationView });
      return true;
    }
    if (selection?.kind === "indeterminate") return false;
    invalidatePreparation();
    const loaded = readSelectedSubtitle(sourcePort);
    if (!loaded.ok) {
      if (commitFailure) clearSource(loaded.reason);
      return false;
    }
    const unchanged =
      selectedSourceTrackId === loaded.source.trackId &&
      selectedSourceContentHash === loaded.source.contentHash;
    selectedSourceTrackId = loaded.source.trackId;
    selectedSourceContentHash = loaded.source.contentHash;
    if (!unchanged)
      controller.setSource({
        cues: loaded.source.cues,
        videoTitle: snapshot?.videoTitle,
        contentHash: loaded.source.contentHash,
        format: loaded.source.format,
      });
    updateSidebarState({
      source: {
        format: loaded.source.format,
        cueCount: loaded.source.cues.length,
        warnings: loaded.source.decode.warnings,
      },
      sourceIssue: null,
      sourcePreparation: null,
    });
    return true;
  };

  const attemptSourceReload = (): void => {
    sourceSelectionTimer = null;
    if (!sourceLoadingAllowed()) {
      suspendSourceLoading();
      return;
    }
    const finalAttempt = sourceReloadAttempt >= 4;
    if (loadSource(finalAttempt) || finalAttempt) return;
    sourceReloadAttempt += 1;
    sourceSelectionTimer = hostTimers.setTimeout(attemptSourceReload, 250);
  };

  const scheduleSourceReload = (): void => {
    if (!sourceLoadingAllowed()) {
      suspendSourceLoading();
      return;
    }
    const selectedId = runtime.core.subtitle.id;
    sourceSelectionTimer?.cancel();
    sourceReloadAttempt = 0;
    if (selectedId !== selectedSourceTrackId) {
      invalidatePreparation();
      selectedSourceTrackId = selectedId;
      selectedSourceContentHash = null;
      controller.setSource(null);
      updateSidebarState({ source: null, sourceIssue: null, sourcePreparation: null });
    }
    if (loadSource(false)) return;
    sourceSelectionTimer = hostTimers.setTimeout(attemptSourceReload, 250);
  };

  runtime.sidebar.loadFile("dist/ui/sidebar.html");
  installCredentialMainRelay(
    {
      onMessage: (name, callback) => runtime.sidebar.onMessage(name, callback),
      postMessage: queueSidebarMessage,
    },
    runtime.global,
    {
      onDraftModels: (message) =>
        modelCatalogSync.begin(playerId, {
          requestId: message.requestId,
          contextToken: message.payload.frame.context.snapshotDigest,
          trigger: "manual",
          cacheResult: false,
        }).forwarded,
    },
  );
  runtime.sidebar.onMessage("support:open", (raw: unknown) => {
    if (!uiLanguage || !playerWired) return;
    let requestId: string;
    try {
      requestId = parseSupportOpenRequest(raw).requestId;
    } catch {
      return;
    }
    let ok = false;
    try {
      ok = runtime.utils.open(supportPageUrl(uiLanguage.locale)) === true;
    } catch {
      ok = false;
    }
    queueSidebarMessage("support:open-result", {
      requestId,
      authorityId: uiLanguage.authorityId,
      ok,
    });
    flushSidebarMessages();
  });
  runtime.sidebar.onMessage("ui:ready", () => {
    if (!playerWired) {
      if (legacyWindowVisibility && legacyWindowClosed) {
        legacyWindowClosed = false;
        scheduleInitializePlayer();
      }
      return;
    }
    if (sourceLoadingAllowed()) scheduleSourceReload();
    else if (!sourceLoadingAllowed()) suspendSourceLoading();
    requestUiLanguage();
    requestProfileActivation();
    requestOverlayPosition();
    requestSubtitleStyle();
    flushSidebar();
  });
  runtime.sidebar.onMessage("ui:poll", () => {
    if (!playerWired) {
      if (!legacyWindowVisibility && hostRuntime.core.window.visible) scheduleInitializePlayer();
      return;
    }
    hostClock.pulse();
    hostRuntime.global?.postMessage("runtime:tick", {});
    requestUiLanguage();
    updateSidebarState();
    flushSidebar();
  });
  runtime.sidebar.onMessage("runtime:tick", () => {
    if (!playerWired) return;
    hostClock.pulse();
    hostRuntime.global?.postMessage("runtime:tick", {});
    flushSidebarMessages();
  });
  runtime.sidebar.onMessage("overlay-position:preview", (raw: unknown) => {
    try {
      const message = parseOverlayPositionPreview(raw);
      translationOverlay.setPosition(message.payload.position);
      runtime.global.postMessage("overlay-position:preview", message);
    } catch {
      return;
    }
  });
  runtime.sidebar.onMessage("overlay-position:save", (raw: unknown) => {
    try {
      const message = parseOverlayPositionSave(raw);
      translationOverlay.setPosition(message.payload.position);
      runtime.global.postMessage("overlay-position:save", message);
    } catch {
      return;
    }
  });
  runtime.sidebar.onMessage("subtitle-style:get", (raw: unknown) => {
    try {
      runtime.global.postMessage("subtitle-style:get", parseSubtitleStyleGet(raw));
    } catch {
      return;
    }
  });
  runtime.sidebar.onMessage("subtitle-style:edit", (raw: unknown) => {
    try {
      const message = parseSubtitleStyleEdit(raw);
      const localStyle = withSubtitleStyleField(
        effectiveSubtitleStyle(),
        message.payload.field,
        message.payload.value,
      );
      translationOverlay.setStyle(localStyle);
      runtime.global.postMessage("subtitle-style:edit", message);
    } catch {
      return;
    }
  });
  runtime.sidebar.onMessage("subtitle-style:picker-open", (raw: unknown) => {
    try {
      flushSidebar();
      runtime.global.postMessage("subtitle-style:picker-open", parseSubtitleStylePickerOpen(raw));
    } catch {
      return;
    }
  });
  runtime.sidebar.onMessage("subtitle-style:picker-focus", (raw: unknown) => {
    try {
      flushSidebar();
      runtime.global.postMessage("subtitle-style:picker-focus", parseSubtitleStyleGet(raw));
    } catch {
      return;
    }
  });
  runtime.sidebar.onMessage("translation:set-enabled", (raw: unknown) => {
    const enabled = Boolean((raw as { payload?: { enabled?: unknown } }).payload?.enabled);
    controller.setEnabled(enabled);
    if (!enabled) {
      suspendSourceLoading();
    } else scheduleSourceReload();
    translationEnabledPreferences.save(enabled);
    updateSidebarState();
    queueSidebarMessage("operation:result", {
      requestId: (raw as { requestId?: unknown }).requestId,
      ok: true,
      action: "translation",
    });
    flushSidebar();
  });
  runtime.sidebar.onMessage("subtitle:retry-preparation", (raw: unknown) => {
    let requestId: string | undefined;
    try {
      const message = parseRetrySubtitlePreparation(raw);
      requestId = message.requestId;
      if (!sourceLoadingAllowed()) throw new Error("INVALID_RETRY");
      const snapshot = sourcePort.selectionSnapshot();
      const selection = snapshot ? classifySubtitleSelection(snapshot) : null;
      if (selection?.kind !== "embedded") throw new Error("INVALID_RETRY");
      const key = preparationKey(selection.track, selection.media.mediaEpoch);
      if (!preparation || preparation.view?.canRetry !== true || key !== embeddedPreparationKey)
        throw new Error("INVALID_RETRY");
      preparationView = {
        state: "preparing",
        origin: "embedded",
        ...(selection.track.codec === "external" ? {} : { codec: selection.track.codec }),
        canRetry: false,
        canReselect: true,
      };
      updateSidebarState({ source: null, sourceIssue: null, sourcePreparation: preparationView });
      const epoch = selection.media.mediaEpoch;
      void preparation.retry().then((prepared) => acceptPrepared(key, epoch, prepared));
      queueSidebarMessage("operation:result", {
        requestId,
        ok: true,
        action: "retry-preparation",
      });
    } catch {
      queueSidebarMessage("operation:result", {
        requestId,
        ok: false,
        action: "retry-preparation",
      });
    }
    flushSidebar();
  });
  runtime.sidebar.onMessage("defaults:save", (raw: unknown) => {
    try {
      const message = parseTargetLanguageSave(raw);
      if (
        !targetLanguageSession.begin({
          requestId: message.requestId,
          revision: message.revision,
          targetLanguage: message.payload.targetLanguage,
        })
      )
        throw new Error("LANGUAGE_SAVE_NOT_AVAILABLE");
      updateSidebarState({ languageSavePending: true });
      runtime.global.postMessage("defaults:save", message);
    } catch {
      const requestId = (raw as { requestId?: unknown }).requestId;
      if (typeof requestId === "string") targetLanguageSession.fail(requestId);
      queueSidebarMessage("operation:result", {
        requestId,
        ok: false,
        action: "languages",
      });
    }
    flushSidebar();
  });

  runtime.sidebar.onMessage("provider:test", (raw: unknown) => {
    try {
      runtime.global.postMessage("provider:test", parseProviderTestRequest(raw));
    } catch {
      queueSidebarMessage("operation:error", {
        requestId: (raw as { requestId?: unknown })?.requestId,
        code: "INVALID_MESSAGE",
        userAction: "NONE",
      });
    }
  });
  runtime.sidebar.onMessage("provider:test-cancel", (raw: unknown) => {
    try {
      runtime.global.postMessage("provider:test-cancel", parseProviderTestCancelRequest(raw));
    } catch {
      return;
    }
  });
  runtime.sidebar.onMessage("profile-activation:set", (raw: unknown) => {
    try {
      runtime.global.postMessage("profile-activation:set", parseProfileActivationSet(raw));
    } catch {
      queueSidebarMessage("operation:error", {
        requestId: (raw as { requestId?: unknown })?.requestId,
        code: "INVALID_MESSAGE",
        userAction: "NONE",
      });
    }
  });
  runtime.sidebar.onMessage("provider:models-cancel", (raw: unknown) => {
    try {
      const message = parseProviderModelsCancelRequest(raw);
      if ("modelRequestId" in message.payload)
        modelCatalogSync.cancel(playerId, message.payload.modelRequestId);
      else modelCatalogSync.remove(playerId);
      runtime.global.postMessage("provider:models-cancel", message);
    } catch {
      return;
    }
  });
  runtime.sidebar.onMessage("provider:models", (raw: unknown) => {
    try {
      const message = parseProviderModelsRequest(raw);
      const started = modelCatalogSync.begin(playerId, {
        requestId: message.requestId,
        contextToken: modelCatalogContextToken(message.payload),
        trigger: message.payload.trigger,
      });
      if (started.forwarded) runtime.global.postMessage("provider:models", message);
    } catch {
      queueSidebarMessage("operation:error", {
        requestId: (raw as { requestId?: unknown })?.requestId,
        code: "INVALID_MESSAGE",
        userAction: "NONE",
      });
    }
  });
  runtime.sidebar.onMessage("profile:delete-request", (raw: unknown) => {
    try {
      runtime.global.postMessage("profile:delete", parseProfileDeleteRequest(raw));
    } catch {
      queueSidebarMessage("operation:error", {
        requestId: (raw as { requestId?: unknown })?.requestId,
        code: "INVALID_MESSAGE",
        userAction: "NONE",
      });
      flushSidebar();
    }
  });
  runtime.global.onMessage("ui-language:state", (raw: unknown) => {
    try {
      const result = parseUiLanguageState(raw);
      if (result.requestId !== uiLanguageRequestId || uiLanguage) return;
      const authority = profileActivationSync.snapshot;
      if (authority && result.context.authorityId !== authority.authorityId) return;
      uiLanguage = result.context;
      updateSidebarState();
      flushSidebar();
    } catch {
      runtime.console.log("UI_LANGUAGE_CONTEXT_REJECTED");
    }
  });
  runtime.global.onMessage("profile-activation:state", (raw: unknown) => {
    try {
      const wrapped = raw as { requestId?: unknown; authority?: unknown };
      const hasWrappedAuthority =
        raw !== null &&
        typeof raw === "object" &&
        !Array.isArray(raw) &&
        typeof wrapped.requestId === "string" &&
        wrapped.authority !== undefined;
      const accepted = applyProfileAuthority(
        parseProfileActivationState(hasWrappedAuthority ? wrapped.authority : raw),
        hasWrappedAuthority ? (wrapped.requestId as string) : undefined,
      );
      if (accepted) scheduleProfileRequest();
    } catch {
      return;
    }
  });
  runtime.global.onMessage("profile-activation:result", (raw: unknown) => {
    try {
      const result = parseProfileActivationResult(raw);
      applyProfileAuthority(result.authority);
      queueSidebarMessage("profile-activation:result", result);
    } catch {
      return;
    }
  });
  runtime.global.onMessage("profiles:result", (raw: unknown) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const result = raw as {
      requestId?: unknown;
      authorityId?: unknown;
      stateVersion?: unknown;
      profiles?: unknown;
    };
    if (
      typeof result.requestId !== "string" ||
      typeof result.authorityId !== "string" ||
      !Number.isSafeInteger(result.stateVersion) ||
      !Array.isArray(result.profiles) ||
      !result.profiles.every(
        (profile) =>
          profile &&
          typeof profile === "object" &&
          typeof (profile as { profileId?: unknown }).profileId === "string",
      )
    )
      return;
    const accepted = acceptVersionedProfileListResult(profileListState, {
      requestId: result.requestId,
      authorityId: result.authorityId,
      stateVersion: result.stateVersion as number,
      profiles: result.profiles as AuthorityProfile[],
    });
    if (accepted === profileListState) return;
    profileListState = accepted;
    updateSidebarState({
      profiles: profileListState.profiles,
      profileListPhase: "settled",
    });
  });
  runtime.global.onMessage("overlay-position:state", (raw: unknown) => {
    try {
      const state = parseOverlayPositionState(raw);
      if (!overlayPosition.apply(state)) return;
      translationOverlay.setPosition(state.position);
      updateSidebarState({ overlayPosition: overlayPosition.snapshot });
    } catch {
      return;
    }
  });
  runtime.global.onMessage("overlay-position:save-result", (raw: unknown) => {
    try {
      const result = parseOverlayPositionSaveResult(raw);
      const state = parseOverlayPositionState(
        result.ok
          ? {
              phase: "committed",
              position: result.position,
              committedPosition: result.position,
              intentSequence: result.intentSequence,
              committedRevision: result.committedRevision,
            }
          : {
              phase: "reverted",
              position: result.committedPosition,
              committedPosition: result.committedPosition,
              intentSequence: result.intentSequence,
              committedRevision: result.committedRevision,
            },
      );
      if (overlayPosition.apply(state)) {
        translationOverlay.setPosition(state.position);
        updateSidebarState({ overlayPosition: overlayPosition.snapshot });
      }
      queueSidebarMessage("operation:result", {
        ...result,
        action: "overlay-position",
      });
    } catch {
      return;
    }
  });
  runtime.global.onMessage("subtitle-style:state", (raw: unknown) => {
    try {
      const state = parseSubtitleStyleState(raw);
      if (!subtitleStyle.apply(state)) return;
      translationOverlay.setStyle(effectiveSubtitleStyle());
      updateSidebarState({ subtitleStyle: subtitleStyle.snapshot });
      queueSidebarMessage("subtitle-style:state", state);
    } catch {
      return;
    }
  });
  runtime.global.onMessage("subtitle-style:save-result", (raw: unknown) => {
    try {
      const result = parseSubtitleStyleSaveResult(raw);
      subtitleStyle.apply(result.authority);
      translationOverlay.setStyle(effectiveSubtitleStyle());
      updateSidebarState({ subtitleStyle: subtitleStyle.snapshot });
      queueSidebarMessage("subtitle-style:save-result", result);
    } catch {
      return;
    }
  });
  runtime.global.onMessage("subtitle-style:picker-result", (raw: unknown) => {
    try {
      const result = parseSubtitleStylePickerResult(raw);
      subtitleStyle.apply(result.authority);
      translationOverlay.setStyle(effectiveSubtitleStyle());
      updateSidebarState({ subtitleStyle: subtitleStyle.snapshot });
      queueSidebarMessage("subtitle-style:picker-result", result);
    } catch {
      return;
    }
  });
  runtime.global.onMessage("provider:test-result", (raw: unknown) => {
    try {
      queueSidebarMessage("provider:test-result", parseProviderTestResult(raw));
    } catch {
      return;
    }
  });
  runtime.global.onMessage("provider:models-result", (raw: unknown) => {
    try {
      const result = parseProviderModelsResult(raw);
      if (modelCatalogSync.commit(playerId, result))
        queueSidebarMessage("provider:models-result", result);
    } catch {
      return;
    }
  });
  runtime.global.onMessage("defaults:saved", (raw: unknown) => {
    try {
      const result = parseTargetLanguageSaved(raw);
      const committed = targetLanguageSession.commit(result);
      if (!committed) return;
      controller.setTargetLanguage(committed.targetLanguage);
      updateSidebarState({ languageSavePending: false });
      queueSidebarMessage("operation:result", {
        requestId: result.requestId,
        ok: true,
        action: "languages",
        targetLanguage: committed.targetLanguage,
        targetLanguageRevision: committed.revision,
      });
    } catch (error) {
      void error;
    }
  });
  runtime.global.onMessage("operation:error", (raw: unknown) => {
    try {
      const result = parseLanguageOperationError(raw);
      if (targetLanguageSession.fail(result.requestId)) {
        updateSidebarState({ languageSavePending: false });
        queueSidebarMessage("operation:result", {
          requestId: result.requestId,
          ok: false,
          action: "languages",
        });
        return;
      }
    } catch (error) {
      void error;
    }
    queueSidebarMessage("operation:error", raw);
  });
  runtime.global.onMessage("profile:deleted", (raw: unknown) => {
    queueSidebarMessage("profile:deleted", raw);
  });
  requestProfileActivation();

  const playerEventListeners: Array<{ name: string; id: string }> = [];
  const trackPlayerEvent = (name: string, id: string): void => {
    playerEventListeners.push({ name, id });
  };
  trackPlayerEvent(
    "iina.file-loaded",
    runtime.event.on("iina.file-loaded", () => {
      mediaEpoch += 1;
      sourceSelectionTimer?.cancel();
      invalidatePreparation();
      selectedSourceTrackId = null;
      selectedSourceContentHash = null;
      controller.endFile();
      if (sourceLoadingAllowed()) {
        updateSidebarState({ source: null, sourceIssue: null, sourcePreparation: null });
        scheduleSourceReload();
      } else {
        suspendSourceLoading();
      }
    }),
  );
  trackPlayerEvent(
    "mpv.sid.changed",
    runtime.event.on("mpv.sid.changed", () => {
      if (!sourceLoadingAllowed()) {
        suspendSourceLoading();
        return;
      }
      const selectedId = runtime.core.subtitle.id;
      if (selectedId === selectedSourceTrackId) return;
      scheduleSourceReload();
    }),
  );
  trackPlayerEvent(
    "mpv.track-list.changed",
    runtime.event.on("mpv.track-list.changed", () => {
      if (sourceLoadingAllowed()) scheduleSourceReload();
      else suspendSourceLoading();
    }),
  );
  const overlayRegionListeners = [
    {
      name: "mpv.sub-margin-x.changed",
      id: runtime.event.on("mpv.sub-margin-x.changed", () =>
        translationOverlay.setRegion(overlayRegion.refreshMarginX()),
      ),
    },
    {
      name: "mpv.sub-margin-y.changed",
      id: runtime.event.on("mpv.sub-margin-y.changed", () =>
        translationOverlay.setRegion(overlayRegion.refreshMarginY()),
      ),
    },
    {
      name: "mpv.sub-margin-y-offset.changed",
      id: runtime.event.on("mpv.sub-margin-y-offset.changed", () =>
        translationOverlay.setRegion(overlayRegion.refreshMarginYOffset()),
      ),
    },
    {
      name: "iina.window-fs.changed",
      id: runtime.event.on("iina.window-fs.changed", (fullscreen) =>
        translationOverlay.setRegion(overlayRegion.setFullscreen(fullscreen)),
      ),
    },
  ];
  const overlayRegionTimer = hostTimers.setInterval(() => {
    const region = overlayRegion.pollDynamicInputs();
    if (region) translationOverlay.setRegion(region);
  }, 100);
  let overlayRegionClosed = false;
  const closeOverlayRegion = (): void => {
    if (overlayRegionClosed) return;
    overlayRegionClosed = true;
    overlayRegionTimer.cancel();
    for (const listener of overlayRegionListeners) runtime.event.off(listener.name, listener.id);
    overlayRegion.close();
  };
  trackPlayerEvent("mpv.shutdown", runtime.event.on("mpv.shutdown", closeOverlayRegion));
  trackPlayerEvent(
    "mpv.seek",
    runtime.event.on("mpv.seek", () => {
      preparation?.onSeek();
      controller.onSeek(
        finitePosition(
          runtime.core.status.position === null ? null : runtime.core.status.position * 1_000,
        ),
      );
    }),
  );
  trackPlayerEvent(
    "mpv.end-file",
    runtime.event.on("mpv.end-file", () => {
      mediaEpoch += 1;
      invalidatePreparation();
    }),
  );
  trackPlayerEvent(
    "mpv.end-file",
    runtime.event.on("mpv.end-file", () => controller.endFile()),
  );
  const translationTickTimer = hostTimers.setInterval(() => {
    controller.session.setPaused(runtime.core.status.paused);
    controller.tick(
      finitePosition(
        runtime.core.status.position === null ? null : runtime.core.status.position * 1_000,
      ),
    );
    updateSidebarState();
  }, 350);
  const closeListenerId = runtime.event.on("iina.window-will-close", () => {
    closeOverlayRegion();
    translationTickTimer.cancel();
    translationOverlay.close();
    runtime.global.postMessage("subtitle-style:picker-cancel", {
      requestId: `subtitle-style.close.${playerId}`,
      revision: 1,
      payload: {},
    });
    runtime.global.postMessage("provider:test-cancel", {
      requestId: `provider-test.close.${playerId}`,
      revision: 1,
      payload: {},
    });
    runtime.global.postMessage("provider:models-cancel", {
      requestId: `provider-models.close.${playerId}`,
      revision: 1,
      payload: {},
    });
    globalMailbox.close();
    modelCatalogSync.remove(playerId);
    sourceSelectionTimer?.cancel();
    profileListRequestTimer?.cancel();
    profileInitializationTimer?.cancel();
    currentSelection = null;
    targetLanguageSession.close();
    selectedSourceTrackId = null;
    selectedSourceContentHash = null;
    void preparation?.shutdown();
    preparation = null;
    preparationBootstrap.reset();
    preparationView = null;
    embeddedPreparationKey = null;
    controller.endFile();
    controller.clearProviderSelection();
    updateSidebarState({ source: null, sourceIssue: null, selection: null });
    for (const listener of playerEventListeners) runtime.event.off(listener.name, listener.id);
    runtime.event.off("iina.window-will-close", closeListenerId);
  });
  if (sourceLoadingAllowed()) {
    scheduleSourceReload();
  } else {
    suspendSourceLoading();
  }
  translationOverlay.setRegion(overlayRegion.snapshot);
  requestOverlayPosition();
  requestSubtitleStyle();
  return controller;
}

let playerWired = false;
let initializePlayerTimer: ReturnType<typeof setTimeout> | null = null;
let playerClosedOnce = false;
// IINA 1.4.0 reports visible=false for an onscreen player. Later versions
// expose visibility correctly, including when a closed player is reused.
const legacyWindowVisibility = (() => {
  try {
    return typeof iina !== "undefined" && iina.core.getVersion().iina === "1.4.0";
  } catch {
    return false;
  }
})();
let legacyWindowClosed = false;
const initializePlayer = (): void => {
  initializePlayerTimer = null;
  if (
    playerWired ||
    !iina.core.window.loaded ||
    legacyWindowClosed ||
    (playerClosedOnce && !legacyWindowVisibility && !iina.core.window.visible)
  )
    return;
  playerWired = true;
  wirePlayer(iina, createMailboxPlayerId());
};
const scheduleInitializePlayer = (): void => {
  if (playerWired || initializePlayerTimer !== null) return;
  initializePlayerTimer = setTimeout(initializePlayer, 100);
};
if (typeof iina !== "undefined") {
  iina.event.on("iina.window-loaded", () => {
    legacyWindowClosed = false;
    scheduleInitializePlayer();
  });
  iina.event.on("iina.file-started", () => {
    if (!legacyWindowVisibility || !legacyWindowClosed) return;
    legacyWindowClosed = false;
    scheduleInitializePlayer();
  });
  iina.event.on("iina.window-will-close", () => {
    if (initializePlayerTimer !== null) clearTimeout(initializePlayerTimer);
    initializePlayerTimer = null;
    playerWired = false;
    playerClosedOnce = true;
    legacyWindowClosed = legacyWindowVisibility;
  });
  scheduleInitializePlayer();
}
