import { Component, ErrorInfo, ReactNode } from 'react';
import styles from './ErrorBoundary.module.css';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Đã xảy ra lỗi không xác định.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Unhandled QIZZ UI error:', error, errorInfo);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className={styles.container} role="alert">
          <section className={styles.card}>
            <span className={styles.badge}>QIZZ • SỰ CỐ HIỂN THỊ</span>
            <h1 className={styles.title}>Ứng dụng gặp lỗi đột ngột</h1>
            <p className={styles.description}>
              QIZZ đã ngăn sự cố làm sập cửa sổ. Bạn có thể tải lại ứng dụng để tiếp tục.
            </p>
            {this.state.errorMessage ? (
              <pre className={styles.errorBox}>{this.state.errorMessage}</pre>
            ) : null}
            <button type="button" className={styles.reloadButton} onClick={this.handleReload}>
              Tải lại ứng dụng
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
