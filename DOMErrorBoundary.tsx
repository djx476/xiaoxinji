import React from "react";

/**
 * DOMErrorBoundary — catches the common "removeChild" / "insertBefore" DOM
 * manipulation errors that can occur when React's virtual DOM tree gets out
 * of sync with the real DOM (e.g., browser extensions modifying the page,
 * race conditions during animations, etc.).
 *
 * Also catches "Objects are not valid as a React child" errors (#300) that
 * can occur when AI-generated data contains non-string fields rendered in JSX.
 *
 * When such an error occurs, it simply forces a re-render of the children
 * instead of crashing the entire app.
 */

interface Props {
  children: React.ReactNode;
  /** Optional fallback while recovering (shown for one frame). Defaults to null. */
  fallback?: React.ReactNode;
}

interface State {
  hasError: boolean;
  errorCount: number;
}

function isRecoverableError(msg: string): boolean {
  return (
    msg.includes("removeChild") ||
    msg.includes("insertBefore") ||
    msg.includes("appendChild") ||
    msg.includes("not a child of this node") ||
    msg.includes("Objects are not valid as a React child") ||
    msg.includes("is not valid as a React child") ||
    // React minified error #31 / #300 (objects as children)
    /Minified React error #(31|300)/.test(msg) ||
    // Suspense thenable errors
    msg.includes("suspended thenable")
  );
}

export class DOMErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, errorCount: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> | null {
    const msg = error?.message || "";
    if (isRecoverableError(msg)) {
      return { hasError: true };
    }
    // Re-throw non-recoverable errors by returning null (won't update state)
    return null;
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    const msg = error?.message || "";
    if (isRecoverableError(msg)) {
      console.warn("[DOMErrorBoundary] Recovered from error:", msg);
      if (msg.includes("React child") || /Minified React error #(31|300)/.test(msg)) {
        console.error("[DOMErrorBoundary] Object-as-child error detected. Component stack:", info.componentStack);
      }
      // Auto-recover after a micro-tick so children re-mount cleanly
      this.setState((prev) => ({ hasError: false, errorCount: prev.errorCount + 1 }));
    } else {
      // Not a recoverable error — rethrow so outer boundaries or default handler can catch it
      throw error;
    }
  }

  render() {
    if (this.state.hasError) {
      return (this.props.fallback ?? null) as React.ReactElement;
    }
    // Use errorCount as key to force fresh mount after recovery.
    // Wrap in a <div> with display:contents (layout-invisible) instead of
    // React.Fragment, because the Figma preview framework injects data-fg-*
    // attributes onto component roots — Fragment cannot accept those props.
    return (
      <div key={this.state.errorCount} style={{ display: 'contents' }}>
        {this.props.children}
      </div>
    );
  }
}
