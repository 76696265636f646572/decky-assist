import { useEffect, useState } from "react";
import { getSettingsVersion, subscribeSettingsVersion } from "../lib/settingsVersion";

export function useSettingsVersion(): number {
  const [version, setVersion] = useState(getSettingsVersion);

  useEffect(() => subscribeSettingsVersion(() => setVersion(getSettingsVersion())), []);

  return version;
}
