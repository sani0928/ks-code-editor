export default function ChatHeaderStatus({ status, error, detail, loading = false }) {
  return (
    <>
      <span className="chat-header-status" role="status" title={!error && status ? detail || status : undefined}>
        {!error && status}
        {!error && status && loading && <span className="chat-loading-dots" aria-hidden="true">...</span>}
      </span>
      <span className="chat-header-status" role="alert" title={error ? detail || error : undefined}>{error}</span>
    </>
  );
}
