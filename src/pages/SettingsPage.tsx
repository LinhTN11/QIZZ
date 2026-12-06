import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import { getVersion } from '@tauri-apps/api/app';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { Select } from '@/components/ui/Select';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/stores/authStore';
import { useUpdateStore } from '@/stores/updateStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { quizRepository } from '@/data/repositories/quizRepository';
import { exportEngine } from '@/engines/exportEngine';
import { QuizSet } from '@/types/models';
import { SPRING_SNAPPY } from '@/styles/motion';
import styles from './SettingsPage.module.css';

const THEME_OPTIONS: { value: 'system' | 'light' | 'dark'; label: string }[] = [
  { value: 'system', label: 'Hệ thống' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
];

export function SettingsPage() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;
  const navigate = useNavigate();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [quizzes, setQuizzes] = useState<QuizSet[]>([]);
  const [selectedQuizId, setSelectedQuizId] = useState<string>('');
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const updateVersion = useUpdateStore((state) => state.version);
  const updateReleaseNotes = useUpdateStore((state) => state.releaseNotes);
  const updatePhase = useUpdateStore((state) => state.phase);
  const updateProgressPct = useUpdateStore((state) => state.progressPct);
  const isCheckingUpdate = useUpdateStore((state) => state.isChecking);
  const updateMessage = useUpdateStore((state) => state.statusMessage);
  const updateError = useUpdateStore((state) => state.errorMessage);
  const checkForUpdates = useUpdateStore((state) => state.checkForUpdates);
  const installUpdate = useUpdateStore((state) => state.installUpdate);

  useEffect(() => {
    if (!isTauri()) return;
    void getVersion()
      .then((ver) => setAppVersion(ver))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!userId) return;
    const loadQuizzes = async () => {
      try {
        const list = await quizRepository.listByUser(userId);
        setQuizzes(list);
        if (list.length > 0) {
          setSelectedQuizId(list[0].id);
        }
      } catch (err) {
        console.error('Failed to load user quizzes:', err);
      }
    };
    void loadQuizzes();
  }, [userId]);

  const handleExport = async (format: 'json' | 'csv') => {
    if (!selectedQuizId) return;
    setIsExporting(true);
    setErrorMessage(null);

    try {
      const selectedQuiz = quizzes.find((q) => q.id === selectedQuizId);
      const quizTitle = selectedQuiz
        ? selectedQuiz.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()
        : 'quiz';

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
      setErrorMessage(err instanceof Error ? err.message : 'Xuất dữ liệu thất bại');
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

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
          const titleInput = prompt('Nhập tiêu đề cho bộ đề CSV:', file.name.replace('.csv', ''));
          if (titleInput === null) {
            setIsImporting(false);
            return;
          }
          newQuizId = await exportEngine.importFromCsv(text, titleInput || 'Bộ đề nhập từ CSV', user.id);
        } else {
          throw new Error('Định dạng không hỗ trợ. Vui lòng chọn tệp .json hoặc .csv.');
        }

        navigate(`/quizzes/${newQuizId}`);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Nhập dữ liệu thất bại. Kiểm tra lại định dạng.');
      } finally {
        setIsImporting(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };

    reader.onerror = () => {
      setErrorMessage('Không thể đọc tệp');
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
      setErrorMessage(err instanceof Error ? err.message : 'Tải mẫu thất bại');
    }
  };

  const handleCheckForUpdates = async () => {
    setErrorMessage(null);
    await checkForUpdates({ manual: true });
  };

  const isInstallingUpdate = updatePhase === 'downloading' || updatePhase === 'installing';
  const hasPendingUpdate = Boolean(updateVersion) && updatePhase !== 'idle';

  return (
    <ContentLayout title="Cài đặt">
      <div className={styles.container}>
        <div className={styles.panel}>
          <div>
            <p className={styles.label}>Giao diện hiển thị</p>
            <p className={styles.help}>
              Chế độ đang áp dụng: {resolvedTheme === 'dark' ? 'Tối (Obsidian Atelier)' : 'Sáng (Mineral Gallery)'}
            </p>
          </div>
          <div className={styles.segmented} role="radiogroup" aria-label="Tùy chọn giao diện">
            {THEME_OPTIONS.map((option) => {
              const isSelected = theme === option.value;
              return (
                <button
                  key={option.value}
                  className={`${styles.option} ${isSelected ? styles.selected : ''}`}
                  type="button"
                  onClick={() => setTheme(option.value)}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="settingsThemePill"
                      className={styles.optionPill}
                      transition={SPRING_SNAPPY}
                    />
                  )}
                  <span className={styles.optionLabel}>{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <h2 className={styles.sectionTitle}>Cập nhật ứng dụng</h2>

        <div className={styles.panel}>
          <div className={styles.updateInfo}>
            <p className={styles.label}>
              Phiên bản QIZZ{appVersion ? ` · Hiện tại v${appVersion}` : ''}
            </p>
            <p className={styles.help}>
              Kiểm tra và cài đặt bản cập nhật mới nhất trực tiếp trong ứng dụng.
            </p>
            {updateMessage && <p className={styles.statusText}>{updateMessage}</p>}
            {updateError && <p className={styles.errorBanner}>{updateError}</p>}

            {hasPendingUpdate && (
              <div className={styles.updateNotesBox}>
                <p className={styles.updateNotesTitle}>
                  Đã có QIZZ v{updateVersion}
                  {updatePhase === 'downloading'
                    ? updateProgressPct !== null
                      ? ` · Đang tải ${updateProgressPct}%`
                      : ' · Đang tải...'
                    : updatePhase === 'installing'
                    ? ' · Đang cài đặt...'
                    : ''}
                </p>
                <ul className={styles.updateNotesList}>
                  {updateReleaseNotes.map((line, idx) => (
                    <li key={`${idx}-${line}`} className={styles.updateNotesItem}>
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className={styles.buttonGroup}>
            {hasPendingUpdate && updatePhase !== 'done' && (
              <button
                type="button"
                className={styles.btn}
                onClick={() => void installUpdate()}
                disabled={isInstallingUpdate}
              >
                {isInstallingUpdate ? 'Đang cập nhật...' : 'Cập nhật ngay'}
              </button>
            )}
            <button
              type="button"
              className={hasPendingUpdate ? styles.btnOutline : styles.btn}
              onClick={handleCheckForUpdates}
              disabled={isCheckingUpdate || isInstallingUpdate}
            >
              {isCheckingUpdate ? 'Đang kiểm tra...' : 'Kiểm tra cập nhật'}
            </button>
          </div>
        </div>

        <h2 className={styles.sectionTitle}>Sao lưu & Di chuyển dữ liệu</h2>

        <div className={styles.importExportSection}>
          {errorMessage && <div className={styles.errorBanner}>{errorMessage}</div>}

          <div className={styles.actionRow}>
            <div>
              <p className={styles.label}>Xuất bộ đề</p>
              <p className={styles.help}>Tải bộ câu hỏi xuống máy dưới định dạng JSON hoặc CSV.</p>
            </div>

            <div className={styles.buttonGroup}>
              <Select
                className={styles.select}
                value={selectedQuizId}
                onChange={setSelectedQuizId}
                disabled={quizzes.length === 0 || isExporting}
                options={
                  quizzes.length === 0
                    ? [{ value: '', label: 'Không có bộ đề' }]
                    : quizzes.map((q) => ({ value: q.id, label: q.title }))
                }
                ariaLabel="Chọn bộ đề để xuất"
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

          <hr className={styles.divider} />

          <div className={styles.actionRow}>
            <div>
              <p className={styles.label}>Nhập bộ đề</p>
              <p className={styles.help}>Chọn tệp sao lưu QIZZ JSON hoặc CSV theo đúng cấu trúc mẫu.</p>
            </div>

            <div className={styles.buttonGroup}>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".json,.csv"
                className={styles.hiddenFileInput}
                aria-label="Tải lên tệp sao lưu bộ đề"
              />
              <button
                type="button"
                className={styles.btnOutline}
                onClick={handleDownloadTemplate}
                disabled={isImporting}
              >
                Tải mẫu CSV
              </button>
              <button
                type="button"
                className={styles.btn}
                onClick={handleImportClick}
                disabled={isImporting}
              >
                {isImporting ? 'Đang nhập...' : 'Chọn tệp & Nhập'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ContentLayout>
  );
}
