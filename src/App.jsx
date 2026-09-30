import { useState, useEffect, useCallback } from 'react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { BundleProvider, useBundle } from './hooks/useBundle';
import { ToastProvider } from './components/Toast';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import FilterChips from './components/FilterChips';
import QuestionList from './components/QuestionList';
import AuthModal from './components/AuthModal';
import PrintDialog from './components/PrintDialog';
import { focusSearchInput, isEditableTarget } from './lib/keyboard';

function AppInner() {
  const { user, checkSession, cancelPending } = useAuth();
  const { sections, loadBundle } = useBundle();
  const [activeSection, setActiveSection] = useState(null);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [searchMode, setSearchMode] = useState('question');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [openSet, setOpenSet] = useState(new Set());
  const [showAuth, setShowAuth] = useState(false);
  const [authPrompt, setAuthPrompt] = useState('');
  const [showPrint, setShowPrint] = useState(false);
  const [ready, setReady] = useState(false);
  const [bootingBundle, setBootingBundle] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const MIN_BOOT_LOADER_MS = 3000;

  useEffect(() => {
    (async () => {
      try {
        const startedAt = Date.now();
        await checkSession();
        await loadBundle();
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(0, MIN_BOOT_LOADER_MS - elapsed);
        if (remaining) await new Promise((r) => setTimeout(r, remaining));
        setReady(true);
      } catch (err) {
        setLoadError(err.message || 'Failed to load study plan');
      }
    })();
  }, [checkSession, loadBundle]);

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Reload bundle after login/register
  useEffect(() => {
    if (!ready || !user) return;
    let cancelled = false;
    (async () => {
      setBootingBundle(true);
      const startedAt = Date.now();
      try {
        await loadBundle();
      } finally {
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(0, 3000 - elapsed);
        await delay(remaining);
        if (!cancelled) setBootingBundle(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (sections.length && !activeSection) {
      const fromHash = location.hash.slice(1);
      setActiveSection(sections.some((s) => s.id === fromHash) ? fromHash : sections[0].id);
    }
  }, [sections, activeSection]);

  useEffect(() => {
    window.addEventListener('hashchange', () => {
      const id = location.hash.slice(1);
      if (id && sections.some((s) => s.id === id)) {
        setActiveSection(id);
      }
    });
  }, [sections]);

  useEffect(() => {
    if (!search.trim()) {
      setDebouncedSearch('');
      return undefined;
    }
    const timer = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (showAuth || showPrint) return;
      const inSearch = Boolean(e.target?.closest?.('[data-search-input]'));
      if ((e.key === '/' || e.key === '\\') && (!isEditableTarget(e.target) || inSearch)) {
        e.preventDefault();
        setSearchMode(e.key === '/' ? 'question' : 'tag');
        focusSearchInput();
        return;
      }
      if (e.key === 'Escape') {
        if (search) {
          e.preventDefault();
          setSearch('');
          if (inSearch) e.target.blur();
        } else if (inSearch) {
          e.target.blur();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [search, showAuth, showPrint]);

  const handleSelectSection = useCallback((id) => {
    setActiveSection(id);
    setOpenSet(new Set());
    setSearch('');
    location.hash = id;
    window.scrollTo({ top: 0 });
  }, []);

  const handleNavigateToQuestion = useCallback((sectionId, questionId) => {
    setActiveSection(sectionId);
    setOpenSet(new Set([`${sectionId}/${questionId}`]));
    setSearch('');
    location.hash = sectionId;
    window.scrollTo({ top: 0 });
  }, []);

  const section = sections.find((s) => s.id === activeSection);

  const handleToggle = useCallback((key) => {
    setOpenSet((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }, []);

  const handleAdvance = useCallback((currentKey) => {
    setOpenSet((prev) => {
      const next = new Set(prev);
      next.delete(currentKey);
      return next;
    });
  }, []);

  const handleExpandAll = useCallback(() => {
    if (!section) return;
    setOpenSet(new Set(section.questions.map((q) => `${section.id}/${q.id}`)));
  }, [section]);

  const handleCollapseAll = useCallback(() => {
    setOpenSet(new Set());
  }, []);

  const handleRequestAuth = useCallback((prompt) => {
    setAuthPrompt(typeof prompt === 'string' ? prompt : '');
    setShowAuth(true);
  }, []);

  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 h-screen px-6 text-center">
        <p className="text-text font-medium">Could not load study plan</p>
        <p className="text-text-dim text-sm max-w-md">{loadError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-2 px-4 py-2 rounded-lg bg-accent text-white text-sm hover:opacity-90"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!ready || bootingBundle) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 h-screen text-text-dim">
        <div className="book-loader" aria-hidden="true">
          <span className="book-loader-page" />
          <span className="book-loader-page" />
          <span className="book-loader-page" />
        </div>
        <p className="m-0 text-sm tracking-wide">Loading your study plan…</p>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-[288px_1fr] min-h-screen max-md:grid-cols-1">
        <Sidebar
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
          search={search}
          searchMode={searchMode}
          onSearchChange={setSearch}
        />
        <main className="min-w-0 px-7 pb-20 max-md:px-4">
          <Topbar
            title={
              debouncedSearch.trim()
                ? (searchMode === 'tag' ? 'Tag search' : 'Search results')
                : (section?.title || '')
            }
            blurb={
              debouncedSearch.trim()
                ? searchMode === 'tag'
                  ? 'Matching tags across all sections. Press / to search questions instead.'
                  : 'Matches across all sections. Press \\ to search tags instead.'
                : (section?.blurb || '')
            }
            onExpandAll={handleExpandAll}
            onCollapseAll={handleCollapseAll}
            onPrint={() => setShowPrint(true)}
            onShowAuth={handleRequestAuth}
          />
          <div className="mb-2 md:hidden">
            <input
              type="search"
              data-search-input="true"
              placeholder={searchMode === 'tag' ? 'Search tags — JDBC, 事务…' : 'Search questions — titles, ids…'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-keyshortcuts="/ \\"
              className="w-full max-w-sm py-2 px-2.5 border border-border rounded-lg bg-bg text-text text-[13px] focus:outline-2 focus:outline-accent-soft focus:border-accent"
            />
          </div>
          <FilterChips active={filter} onChange={setFilter} />
          <QuestionList
            activeSection={activeSection}
            filter={filter}
            search={debouncedSearch}
            searchMode={searchMode}
            openSet={openSet}
            onToggle={handleToggle}
            onAdvance={handleAdvance}
            onRequestAuth={handleRequestAuth}
            onNavigateToQuestion={handleNavigateToQuestion}
            onClearSearch={() => setSearch('')}
          />
        </main>
      </div>

      <AuthModal
        visible={showAuth}
        onClose={() => {
          cancelPending();
          setShowAuth(false);
          setAuthPrompt('');
        }}
        prompt={authPrompt}
      />
      {showPrint && <PrintDialog visible onClose={() => setShowPrint(false)} />}
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BundleProvider>
        <ToastProvider>
          <AppInner />
        </ToastProvider>
      </BundleProvider>
    </AuthProvider>
  );
}
