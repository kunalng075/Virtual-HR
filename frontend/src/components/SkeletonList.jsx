export function SkeletonCards({ count = 3 }) {
  return (
    <div className="list" aria-busy="true" aria-label="Loading items">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="item-card skeleton-card">
          <div className="skeleton-row">
            <div className="skeleton-line skeleton-w-55" />
            <div className="skeleton-pill" />
          </div>
          <div className="skeleton-line skeleton-w-85" />
          <div className="skeleton-line skeleton-w-40" />
        </div>
      ))}
    </div>
  );
}
