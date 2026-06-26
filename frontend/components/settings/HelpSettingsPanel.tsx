import { PanelSection, PanelSectionRow } from "@decky/ui";
import type { ReactNode } from "react";

function Step({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: "0.9em", lineHeight: 1.5, marginBottom: "6px" }}>{children}</div>;
}

export function HelpSettingsPanel() {
  return (
    <>
      <PanelSection title="Provider setup">
        <PanelSectionRow>
          <div>
            <Step>1. Open the <strong>Provider</strong> tab.</Step>
            <Step>
              2. Enter your provider <strong>Base URL</strong> — an OpenAI-compatible endpoint such as
              {" "}
              <code>http://192.168.1.10:11434/v1</code> (Ollama, LM Studio, LiteLLM, …).
            </Step>
            <Step>3. Optionally enter an <strong>API Key</strong> (not needed for most local providers).</Step>
            <Step>4. Tap <strong>Fetch Models</strong> and pick a model from the dropdown.</Step>
            <Step>5. Tap <strong>Test Connection</strong> to confirm the Deck can reach the server.</Step>
            <Step>
              Settings save automatically — text fields when you finish editing, toggles and dropdowns
              immediately. There is no Save button.
            </Step>
          </div>
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Voice input">
        <PanelSectionRow>
          <div>
            <Step>
              Voice input is off by default and fully offline — captured audio is transcribed on-device
              and is never sent to the AI provider.
            </Step>
            <Step>1. Enable <strong>Enable voice input</strong> in the <strong>Voice</strong> tab.</Step>
            <Step>
              2. Pick a <strong>Speech model</strong> and tap <strong>Download model</strong>. Tiny, Base,
              and Small models are faster; Medium is more accurate but slow on Steam Deck.
            </Step>
            <Step>
              3. The vendored <code>sherpa-onnx</code> package and a microphone capture tool
              (<code>parecord</code> or <code>arecord</code>) must be present on the Deck.
            </Step>
            <Step>
              Optionally enable <strong>Continue voice after send</strong> for hands-free follow-up
              questions, and tune the follow-up listen timeout.
            </Step>
          </div>
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Screenshots">
        <PanelSectionRow>
          <div>
            <Step>
              Screenshot options unlock once a provider Base URL is configured. Capture is best-effort via
              {" "}
              <code>grim</code> in Game Mode.
            </Step>
            <Step>
              Choose whether new questions and follow-ups include a screenshot by default, and whether the
              captured image is shown on your message in chat. You can still toggle the camera per message.
            </Step>
          </div>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}
