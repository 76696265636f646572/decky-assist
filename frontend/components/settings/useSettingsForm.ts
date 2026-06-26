import { addEventListener, removeEventListener, toaster } from "@decky/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  VOICE_MODEL_DOWNLOAD_EVENT,
  downloadVoiceModel,
  fetchProviderModels,
  getSettings,
  listVoiceModels,
  saveSettings,
  testProviderConnection,
} from "../../api";
import { bumpSettingsVersion } from "../../lib/settingsVersion";
import type {
  PluginSettings,
  VoiceModelDownloadProgress,
  VoiceModelInfo,
} from "../../types";
import { emptySettings } from "./constants";

export interface SettingsForm {
  settings: PluginSettings;
  models: string[];
  loading: boolean;
  busy: boolean;
  screenshotEnabled: boolean;
  // Voice catalog (loaded lazily)
  voiceModels: VoiceModelInfo[];
  selectedVoiceModelInfo: VoiceModelInfo | undefined;
  downloadingModel: boolean;
  downloadPercent: number | null;
  downloadPhase: "download" | "extract";
  ensureVoiceCatalog: () => void;
  // Local-only and immediate-persist updates
  update: <K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) => void;
  onBlurField: () => void;
  onToggle: <K extends keyof PluginSettings>(key: K, checked: boolean) => void;
  onDropdown: <K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) => void;
  onSlider: <K extends keyof PluginSettings>(key: K, value: number) => void;
  // Action buttons
  onModelChange: (option: { data: unknown }) => void;
  onFetchModels: () => Promise<void>;
  onTestConnection: () => Promise<void>;
  onSelectVoiceModel: (option: { data: unknown }) => Promise<void>;
  onDownloadVoiceModel: () => Promise<void>;
}

export function useSettingsForm(): SettingsForm {
  const [settings, setSettings] = useState<PluginSettings>(emptySettings);
  const [models, setModels] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [voiceModels, setVoiceModels] = useState<VoiceModelInfo[]>([]);
  const [downloadingModel, setDownloadingModel] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [downloadPhase, setDownloadPhase] = useState<"download" | "extract">("download");
  const activeDownloadRef = useRef<string | null>(null);
  const voiceCatalogRequested = useRef(false);

  // Latest settings, so blur/immediate-persist handlers never save a stale copy.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await getSettings();
        if (!cancelled) {
          setSettings(loaded);
          if (loaded.base_url.trim()) {
            try {
              const result = await fetchProviderModels();
              if (!cancelled) {
                setModels(result.models);
              }
            } catch {
              // Model list is optional on load; user can fetch manually.
            }
          }
        }
      } catch (error) {
        toaster.toast({ title: "Settings error", body: String(error) });
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handler = (event: VoiceModelDownloadProgress) => {
      if (event.name !== activeDownloadRef.current) {
        return;
      }
      setDownloadPercent(event.percent);
      setDownloadPhase(event.phase === "extract" ? "extract" : "download");
    };
    const listener = addEventListener(VOICE_MODEL_DOWNLOAD_EVENT, handler);
    return () => {
      removeEventListener(VOICE_MODEL_DOWNLOAD_EVENT, listener);
    };
  }, []);

  // Lazy voice catalog: only fetched the first time the Voice tab is shown.
  const ensureVoiceCatalog = useCallback(() => {
    if (voiceCatalogRequested.current) {
      return;
    }
    voiceCatalogRequested.current = true;
    (async () => {
      try {
        const result = await listVoiceModels();
        setVoiceModels(result.models);
      } catch {
        // Catalog is optional; voice still works with a manually placed model.
      }
    })();
  }, []);

  const selectedVoiceModelInfo = useMemo(
    () => voiceModels.find((model) => model.name === settings.voice_model_name),
    [voiceModels, settings.voice_model_name]
  );

  const screenshotEnabled = Boolean(settings.base_url.trim());

  const update = useCallback(
    <K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) => {
      setSettings((current) => ({ ...current, [key]: value }));
    },
    []
  );

  // Persist the full current settings object and notify dependents.
  const persistAll = useCallback(async (next: PluginSettings) => {
    const saved = await saveSettings(next);
    setSettings(saved);
    settingsRef.current = saved;
    bumpSettingsVersion();
    return saved;
  }, []);

  // Save a single-field patch immediately (toggles/dropdowns/sliders).
  const persistPatch = useCallback(
    async (patch: Partial<PluginSettings>) => {
      const next = { ...settingsRef.current, ...patch };
      setSettings(next);
      settingsRef.current = next;
      try {
        await persistAll(next);
      } catch (error) {
        toaster.toast({ title: "Could not save settings", body: String(error) });
      }
    },
    [persistAll]
  );

  const onBlurField = useCallback(() => {
    void (async () => {
      try {
        await persistAll(settingsRef.current);
      } catch (error) {
        toaster.toast({ title: "Could not save settings", body: String(error) });
      }
    })();
  }, [persistAll]);

  const onToggle = useCallback(
    <K extends keyof PluginSettings>(key: K, checked: boolean) => {
      void persistPatch({ [key]: checked } as Partial<PluginSettings>);
    },
    [persistPatch]
  );

  const onDropdown = useCallback(
    <K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) => {
      void persistPatch({ [key]: value } as Partial<PluginSettings>);
    },
    [persistPatch]
  );

  const onSlider = useCallback(
    <K extends keyof PluginSettings>(key: K, value: number) => {
      void persistPatch({ [key]: value } as Partial<PluginSettings>);
    },
    [persistPatch]
  );

  const onModelChange = useCallback(
    (option: { data: unknown }) => {
      const model = String(option.data ?? "");
      if (!model) {
        return;
      }
      void persistPatch({ model });
    },
    [persistPatch]
  );

  const onFetchModels = useCallback(async () => {
    setBusy(true);
    try {
      await persistAll(settingsRef.current);
      const result = await fetchProviderModels();
      setModels(result.models);
      toaster.toast({
        title: "Models loaded",
        body: `${result.models.length} model(s) available`,
      });
    } catch (error) {
      toaster.toast({ title: "Could not fetch models", body: String(error) });
    } finally {
      setBusy(false);
    }
  }, [persistAll]);

  const onTestConnection = useCallback(async () => {
    setBusy(true);
    try {
      await persistAll(settingsRef.current);
      const result = await testProviderConnection();
      toaster.toast({ title: "Connection OK", body: result.message });
    } catch (error) {
      toaster.toast({ title: "Connection failed", body: String(error) });
    } finally {
      setBusy(false);
    }
  }, [persistAll]);

  const onSelectVoiceModel = useCallback(
    async (option: { data: unknown }) => {
      const name = String(option.data ?? "");
      if (!name || name === settingsRef.current.voice_model_name) {
        return;
      }
      const info = voiceModels.find((model) => model.name === name);
      // Point transcription at the model only once it is on disk; otherwise clear
      // the path so a stale model is not used for the newly chosen language.
      await persistPatch({
        voice_model_name: name,
        voice_model_path: info?.downloaded && info.path ? info.path : "",
      });
    },
    [persistPatch, voiceModels]
  );

  const onDownloadVoiceModel = useCallback(async () => {
    const name = settingsRef.current.voice_model_name;
    if (!name) {
      return;
    }
    activeDownloadRef.current = name;
    setDownloadPercent(null);
    setDownloadPhase("download");
    setDownloadingModel(true);
    try {
      const result = await downloadVoiceModel(name);
      const refreshed = await listVoiceModels();
      setVoiceModels(refreshed.models);
      await persistPatch({ voice_model_name: name, voice_model_path: result.path });
      const info = refreshed.models.find((model) => model.name === name);
      toaster.toast({ title: "Speech model ready", body: info?.label ?? name });
    } catch (error) {
      toaster.toast({ title: "Download failed", body: String(error) });
    } finally {
      setDownloadingModel(false);
      setDownloadPercent(null);
      setDownloadPhase("download");
      activeDownloadRef.current = null;
    }
  }, [persistPatch]);

  return {
    settings,
    models,
    loading,
    busy,
    screenshotEnabled,
    voiceModels,
    selectedVoiceModelInfo,
    downloadingModel,
    downloadPercent,
    downloadPhase,
    ensureVoiceCatalog,
    update,
    onBlurField,
    onToggle,
    onDropdown,
    onSlider,
    onModelChange,
    onFetchModels,
    onTestConnection,
    onSelectVoiceModel,
    onDownloadVoiceModel,
  };
}
