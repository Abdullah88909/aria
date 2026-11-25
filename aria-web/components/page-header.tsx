import type { ReactNode } from "react";

type HeaderArt = "research-folder" | "index-cards" | "checklist" | "binoculars";

// A shared paper cover places each illustration beside its page action.
export function PageHeader({ title, description, art, working = false, actions }: { title: string; description?: ReactNode; art: HeaderArt; working?: boolean; actions?: ReactNode }) {
  return (
    <header className="studio-cover" data-art={art} data-working={working}>
      <div className="brief-wrap studio-cover-inner">
        <div className="studio-title">
          <h1>{title}</h1>
          {description && <p>{description}</p>}
          {actions && <div className="studio-actions">{actions}</div>}
        </div>
        <div className="desk-art" aria-hidden="true">
          <img src={`/artwork/${art}.webp`} alt="" decoding="async" />
        </div>
      </div>
    </header>
  );
}
