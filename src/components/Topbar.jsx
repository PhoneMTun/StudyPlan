import { useAuth } from '../hooks/useAuth';

export default function Topbar({ title, blurb, onExpandAll, onCollapseAll, onPrint, onShowAuth, onGoHome }) {
  const { user, logout } = useAuth();

  return (
    <header className="sticky top-0 z-5 flex items-start justify-between gap-5 py-[22px] pb-3.5 bg-gradient-to-b from-bg via-bg to-transparent backdrop-blur-[3px]">
      <div>
        <h2 className="m-0 text-[22px] font-bold tracking-tight">{title}</h2>
        {blurb && <p className="mt-1 mb-0 text-[13px] text-text-dim max-w-[68ch]">{blurb}</p>}
      </div>
      <div className="flex gap-1.5 shrink-0 items-center">
        <button
          onClick={onGoHome}
          className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong"
          title="Back to the first section"
        >
          Start
        </button>
        {user ? (
          <>
            <span className="text-[13px] font-semibold text-text-dim">{user.username}</span>
            <button onClick={logout} className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong">
              Logout
            </button>
          </>
        ) : (
          <button onClick={() => onShowAuth()} className="text-xs py-1.5 px-2.5 rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong">
            Sign in
          </button>
        )}
        <button onClick={onPrint} className="text-[13px] font-medium py-[7px] px-[13px] rounded-lg bg-accent text-white border-0 cursor-pointer hover:brightness-108">
          Print
        </button>
        <button onClick={onExpandAll} className="text-[13px] font-medium py-[7px] px-[13px] rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong">
          Expand all
        </button>
        <button onClick={onCollapseAll} className="text-[13px] font-medium py-[7px] px-[13px] rounded-lg border border-border bg-panel text-text-dim cursor-pointer hover:text-text hover:border-border-strong">
          Collapse all
        </button>
      </div>
    </header>
  );
}
