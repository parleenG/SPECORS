import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";

const starterText = "";

export default function App() {
  const [draft, setDraft] = useState(starterText);
  const [notice, setNotice] = useState("Your original wording stays yours.");
  const [copied, setCopied] = useState(false);

  async function handoffDraft() {
    const value = draft.trim();
    if (!value) {
      setNotice("Add a request before transferring it.");
      setCopied(false);
      return;
    }

    try {
      if (isTauri()) {
        await writeText(value);
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        throw new Error("Clipboard access is unavailable in this preview.");
      }
      setCopied(true);
      setNotice("Draft copied. Choose the target composer and paste when ready.");
    } catch {
      setCopied(false);
      setNotice("Clipboard transfer failed. Your draft is still here.");
    }
  }

  return (
    <main className="shell">
      <header className="topbar" data-tauri-drag-region>
        <div className="brand-lockup" data-tauri-drag-region>
          <div className="brand-mark" aria-hidden="true">S</div>
          <div data-tauri-drag-region>
            <div className="brand-name">SPECORS</div>
            <div className="brand-caption">INTENT · CLARITY · CONTROL</div>
          </div>
        </div>
        <div className="phase-chip"><span /> FOUNDATION BUILD</div>
      </header>

      <section className="intro">
        <div className="eyebrow">YOUR THOUGHT, ENGINEERED</div>
        <h1>What are we<br /><em>building?</em></h1>
        <p>Start with the request as you would naturally say it. SPECORS will help make it precise without changing what you mean.</p>
      </section>

      <section className="composer">
        <div className="composer-heading">
          <label htmlFor="request">YOUR REQUEST</label>
          <span>{draft.length} characters</span>
        </div>
        <textarea
          id="request"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setCopied(false);
            setNotice("Your original wording stays yours.");
          }}
          placeholder="Describe what you want to build or change..."
          spellCheck
        />
        <div className="composer-footer">
          <span className="privacy-note"><span className="lock">◇</span> Draft stays in this window</span>
          <button className="transfer-button" onClick={handoffDraft} disabled={!draft.trim()}>
            <span>{copied ? "Copied" : "Copy draft"}</span>
            <span aria-hidden="true">{copied ? "✓" : "↗"}</span>
          </button>
        </div>
      </section>

      <div className={copied ? "notice success" : "notice"} role="status">
        <span className="notice-dot" />
        {notice}
      </div>

      <footer className="bottom">
        <div className="bottom-line" />
        <div><span>SPECORS</span><span>PHASE 01 / DESKTOP FOUNDATION</span></div>
        <p>Foundation prototype. Prompt intelligence and verified app insertion are not active yet.</p>
      </footer>
    </main>
  );
}
