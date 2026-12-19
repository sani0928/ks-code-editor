function Lines({ count = 3 }) {
  return <span className="sk-lines">
    {Array.from({ length: count }, (_, index) => <i key={index} />)}
  </span>;
}

function Cards({ count = 3 }) {
  return <span className="sk-cards">
    {Array.from({ length: count }, (_, index) => <span key={index}><i /><i /></span>)}
  </span>;
}

function Shape({ variant }) {
  switch (variant) {
    case 'inline':
      return <i />;
    case 'workspace':
      return <>
        <span className="sk-tools"><i /><i /><i /></span>
        <span className="sk-files"><Lines count={8} /></span>
        <span className="sk-editor"><Lines count={10} /></span>
        <span className="sk-output"><Lines /></span>
      </>;
    case 'code':
      return <span className="sk-editor"><Lines count={10} /></span>;
    case 'article':
      return <><i className="sk-title" /><Lines /><i className="sk-image" /><Lines count={4} /></>;
    case 'profile':
      return <><span className="sk-person"><i /><Lines count={2} /></span><Cards /><Lines count={5} /></>;
    case 'dashboard':
      return <>
        <i className="sk-title" />
        <Cards count={2} />
        <span className="sk-details"><i className="sk-image" /><Lines count={7} /></span>
      </>;
    case 'report':
    case 'goals':
      return <><i className="sk-title" /><Cards /><Lines count={5} /></>;
    case 'evaluation':
      return <><span className="sk-summary"><i /><Lines count={4} /></span><Lines /><Lines /></>;
    case 'plan':
    case 'reviews':
      return <><i className="sk-title" /><Lines /><Lines /><Lines /></>;
    default:
      return <Lines />;
  }
}

// A status label remains available to screen readers, including inside existing live regions.
export default function Skeleton({ variant = 'lines', label, className }) {
  return <span className={className} data-skeleton={variant} role={label ? 'status' : undefined}>
    {label && <span className="sk-label">{label}</span>}
    <span className="sk-shape" aria-hidden="true"><Shape variant={variant} /></span>
  </span>;
}
