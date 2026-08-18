import { createContext, useContext, useState, useCallback, useRef } from 'react';
import { api } from '../api';

const BundleContext = createContext(null);

export function BundleProvider({ children }) {
  const [sections, setSections] = useState([]);
  const [progress, setProgress] = useState({});
  const [notes, setNotes] = useState({});
  const [loaded, setLoaded] = useState(false);
  const saveTimer = useRef(null);
  const noteSaveTimer = useRef(null);

  const loadBundle = useCallback(async () => {
    try {
      const bundle = await api.bundle();
      setSections(bundle.sections);
      setProgress(bundle.progress || {});
      setNotes(bundle.notes || {});
      setLoaded(true);
      return bundle;
    } catch (err) {
      if (err.message === 'Failed to fetch' || err.message === 'Invalid server response') {
        throw Object.assign(new Error('Cannot reach the API server. Run `npm run dev:api` or `npm start` in another terminal.'), { cause: err });
      }
      throw err;
    }
  }, []);

  const updateAnswer = useCallback(async (sectionId, questionId, answer) => {
    await api.saveAnswer(sectionId, questionId, answer);
    setSections((prev) =>
      prev.map((s) =>
        s.id === sectionId
          ? { ...s, questions: s.questions.map((q) => (q.id === questionId ? { ...q, answer } : q)) }
          : s
      )
    );
  }, []);

  const updateProgress = useCallback((questionId, patch) => {
    setProgress((prev) => {
      const next = { ...prev, [questionId]: { ...(prev[questionId] || { status: 'not-started', starred: false }), ...patch } };
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => { api.saveProgress(next).catch(() => {}); }, 500);
      return next;
    });
  }, []);

  const updateNote = useCallback((questionId, content) => {
    setNotes((prev) => {
      const next = { ...prev, [questionId]: content };
      clearTimeout(noteSaveTimer.current);
      noteSaveTimer.current = setTimeout(() => { api.saveNote(questionId, content).catch(() => {}); }, 500);
      return next;
    });
  }, []);

  return (
    <BundleContext.Provider value={{ sections, progress, notes, loaded, loadBundle, updateAnswer, updateProgress, updateNote }}>
      {children}
    </BundleContext.Provider>
  );
}

export function useBundle() {
  return useContext(BundleContext);
}
