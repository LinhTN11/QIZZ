import { useEffect, useRef, useState } from 'react';
import { Select } from '@/components/ui/Select';
import { useNavigate } from 'react-router';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { check } from '@tauri-apps/plugin-updater';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/stores/authStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { quizRepository } from '@/data/repositories/quizRepository';
import { exportEngine } from '@/engines/exportEngine';
import { QuizSet } from '@/types/models';
import styles from './SettingsPage.module.css';

const THEME_OPTIONS = ['system', 'light', 'dark'] as const;

export function SettingsPage() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [quizzes, setQuizzes] = useState<QuizSet[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState<string>('');
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // 1. Load user's quizzes for export selection
  useEffect(() => {
    if (!user) return;
    const loadQuizzes = async () => {
      try {
        const list = await quizRepository.listByUser(user.id);
        setQuizzes(list);
        if (list.length > 0) {
          setSelectedQuizId(list[0].id);
        }
      } catch (err) {
        console.error('Failed to load user quizzes:', err);
      }
    };
    void loadQuizzes();
  }, [user]);

  // 2. Trigger JSON/CSV Export
  const handleExport = async (format: 'json' | 'csv') => {
    if (!selectedQuizId) return;
    setIsExporting(true);
    setErrorMessage(null);

    try {
      const selectedQuiz = quizzes.find((q) => q.id === selectedQuizId);
      const quizTitle = selectedQuiz ? selectedQuiz.title.replace(/[^a-z0-9]/gi, '_').toLowerCase() : 'quiz';
      
      let content = '';
      let mimeType = '';
      let fileExtension = '';

      if (format === 'json') {
        content = await exportEngine.exportToJson(selectedQuizId);
        mimeType = 'application/json';
        fileExtension = 'json';
      } else {
        content = await exportEngine.exportToCsv(selectedQuizId);
        mimeType = 'text/csv';
        fileExtension = 'csv';
      }

      // Download trigger
      if (isTauri()) {
        await invoke('save_file', {
          content,
          defaultName: `${quizTitle}_export.${fileExtension}`,
          filterName: format === 'json' ? 'JSON' : 'CSV',
          filterExt: fileExtension,
        });
      } else {
        const blob = new Blob([content], { type: `${mimeType};charset=utf-8;` });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `${quizTitle}_export.${fileExtension}`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setIsExporting(false);
    }
  };

  // 3. Trigger Import Click
  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  // 4. Handle File Select and Import
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !user) return;

    const file = files[0];
    setIsImporting(true);
    setErrorMessage(null);

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        let newQuizId = '';

        if (file.name.endsWith('.json')) {
          newQuizId = await exportEngine.importFromJson(text, user.id);
        } else if (file.name.endsWith('.csv')) {
          const titleInput = prompt('Enter a title for the imported CSV quiz:', file.name.replace('.csv', ''));
          if (titleInput === null) {
            // User cancelled prompt
            setIsImporting(false);
            return;
          }
          newQuizId = await exportEngine.importFromCsv(text, titleInput || 'Imported CSV Quiz', user.id);
        } else {
          throw new Error('Unsupported file format. Please select a .json or .csv file.');
        }

        // Navigate to the newly imported quiz set detail page
        navigate(`/quizzes/${newQuizId}`);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Import failed. Check format validity.');
      } finally {
        setIsImporting(false);
        // Clear input so selecting the same file again triggers change event
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };

    reader.onerror = () => {
      setErrorMessage('Failed to read file');
      setIsImporting(false);
    };

    reader.readAsText(file);
  };

  const handleDownloadTemplate = async () => {
    const csvContent = 
      'Question Text,Type,Explanation,Options (split by |),Correct Options/Blanks (split by |),Case Sensitive (true/false)\n' +
      '"What is 2+2?","single_choice","Basic arithmetic.","3|4|5|6","4","false"\n' +
      '"Select prime numbers","multiple_choice","2, 3, and 5 are prime numbers.","2|3|4|5","2|3|5","false"\n' +
      '"The capital of France is ___","fill_in_blank","Paris is the capital.","","Paris|paris","false"\n' +
      '"Explain gravity in your own words.","open_ended","Gravity explanation.","","","false"\n';

    try {
      if (isTauri()) {
        await invoke('save_file', {
          content: csvContent,
          defaultName: 'qizz_csv_template.csv',
          filterName: 'CSV',
          filterExt: 'csv',
        });
      } else {
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', 'qizz_csv_template.csv');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const handleCheckForUpdates = async () => {
    setIsCheckingUpdate(true);
    setUpdateMessage(null);
    setErrorMessage(null);

    try {
      if (!isTauri()) {
        setUpdateMessage('Updates are only available in the desktop app.');
        return;
      }

      const update = await check();

      if (!update) {
        setUpdateMessage('QIZZ is already up to date.');
        return;
      }

      setUpdateMessage(`Downloading QIZZ ${update.version}...`);
      await update.downloadAndInstall();
      setUpdateMessage('Update installed. Please close and reopen QIZZ to finish.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to check for updates');
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  return (
    <ContentLayout title="Settings">
      <div className={styles.panel} style={{ marginBottom: 'var(--space-6)' }}>
        <div>
          <p className={styles.label}>Theme</p>
          <p className={styles.help}>Resolved theme: {resolvedTheme}</p>
        </div>
        <div className={styles.segmented} aria-label="Theme preference">
          {THEME_OPTIONS.map((option) => (
            <button
              key={option}
              className={`${styles.option} ${theme === option ? styles.selected : ''}`}
              type="button"
              onClick={() => setTheme(option)}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <h2 className={styles.sectionTitle}>App Updates</h2>

      <div className={styles.panel} style={{ marginBottom: 'var(--space-6)' }}>
        <div>
          <p className={styles.label}>QIZZ Updates</p>
          <p className={styles.help}>
            Check for a newer desktop version and install it without downloading the installer manually.
          </p>
          {updateMessage && <p className={styles.statusText}>{updateMessage}</p>}
        </div>
        <button
          type="button"
          className={styles.btn}
          onClick={handleCheckForUpdates}
          disabled={isCheckingUpdate}
        >
          {isCheckingUpdate ? 'Checking...' : 'Check for Updates'}
        </button>
      </div>

      <h2 className={styles.sectionTitle}>Backup & Migration</h2>
      
      <div className={styles.importExportSection}>
        {errorMessage && (
          <div style={{ color: 'var(--color-accent-error)', fontSize: 'var(--font-size-sm)', fontWeight: 500 }}>
            {errorMessage}
          </div>
        )}

        {/* Export Card */}
        <div className={styles.actionRow}>
          <div>
            <p className={styles.label}>Export Quiz Set</p>
            <p className={styles.help}>Download a quiz set to your device in JSON or CSV format.</p>
          </div>
          
          <div className={styles.buttonGroup}>
            <Select
              className={styles.select}
              value={selectedQuizId}
              onChange={setSelectedQuizId}
              disabled={quizzes.length === 0 || isExporting}
              options={
                quizzes.length === 0
                  ? [{ value: '', label: 'No quizzes found' }]
                  : quizzes.map((q) => ({ value: q.id, label: q.title }))
              }
              ariaLabel="Select quiz to export"
            />
            <button
              type="button"
              className={styles.btn}
              onClick={() => handleExport('json')}
              disabled={!selectedQuizId || isExporting}
            >
              JSON
            </button>
            <button
              type="button"
              className={styles.btnOutline}
              onClick={() => handleExport('csv')}
              disabled={!selectedQuizId || isExporting}
            >
              CSV
            </button>
          </div>
        </div>

        <hr style={{ border: 0, borderTop: '1px solid var(--color-bg-secondary)', margin: 0 }} />

        {/* Import Card */}
        <div className={styles.actionRow}>
          <div>
            <p className={styles.label}>Import Quiz Set</p>
            <p className={styles.help}>Select a QIZZ JSON backup or formatted CSV to import custom questions.</p>
          </div>

          <div className={styles.buttonGroup}>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".json,.csv"
              style={{ display: 'none' }}
              aria-label="Upload quiz backup file"
            />
            <button
              type="button"
              className={styles.btnOutline}
              onClick={handleDownloadTemplate}
              disabled={isImporting}
            >
              Download Template
            </button>
            <button
              type="button"
              className={styles.btn}
              onClick={handleImportClick}
              disabled={isImporting}
            >
              {isImporting ? 'Importing...' : 'Choose File & Import'}
            </button>
          </div>
        </div>
      </div>
    </ContentLayout>
  );
}
