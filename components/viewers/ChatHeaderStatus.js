import Skeleton from '../UI/Skeleton.js';

export default function ChatHeaderStatus({ status, error, detail, loading = false }) {
  return (
    <>
      <span className="chat-header-status" role="status" title={!error && status ? detail || status : undefined}>
        {!error && (status && loading ? <Skeleton variant="inline" label={status} /> : status)}
      </span>
      <span className="chat-header-status" role="alert" title={error ? detail || error : undefined}>{error}</span>
    </>
  );
}
