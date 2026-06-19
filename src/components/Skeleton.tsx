export function SkeletonBox({ width = '100%', height = 16, radius = 6, style = {} }: {
  width?: number | string;
  height?: number | string;
  radius?: number;
  style?: React.CSSProperties;
}) {
  return (
    <div className="skeleton" style={{ width, height, borderRadius: radius, ...style }} />
  );
}

export function SkeletonProductCard() {
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      <SkeletonBox height={220} radius={0} />
      <div style={{ padding: '16px 18px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SkeletonBox height={13} width="40%" />
        <SkeletonBox height={18} width="75%" />
        <SkeletonBox height={13} width="90%" />
        <SkeletonBox height={13} width="60%" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
          <SkeletonBox height={22} width={60} />
          <SkeletonBox height={36} width={110} radius={99} />
        </div>
      </div>
    </div>
  );
}

export function SkeletonBlogCard() {
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      <SkeletonBox height={180} radius={0} />
      <div style={{ padding: '18px 18px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SkeletonBox height={13} width="35%" />
        <SkeletonBox height={18} width="85%" />
        <SkeletonBox height={18} width="65%" />
        <SkeletonBox height={13} width="90%" style={{ marginTop: 4 }} />
        <SkeletonBox height={13} width="70%" />
      </div>
    </div>
  );
}

export function SkeletonOrderRow() {
  return (
    <div className="card" style={{ padding: '20px 24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SkeletonBox height={14} width={140} />
          <SkeletonBox height={13} width={100} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <SkeletonBox height={26} width={90} radius={99} />
          <SkeletonBox height={26} width={90} radius={99} />
          <SkeletonBox height={22} width={60} />
        </div>
      </div>
    </div>
  );
}

export function SkeletonArticle() {
  return (
    <div className="wrap" style={{ maxWidth: 760, padding: '32px 32px 0' }}>
      <SkeletonBox height={14} width={100} style={{ marginBottom: 24 }} />
      <SkeletonBox height={13} width={120} style={{ marginBottom: 18 }} />
      <SkeletonBox height={44} width="90%" style={{ marginBottom: 12 }} />
      <SkeletonBox height={44} width="70%" style={{ marginBottom: 18 }} />
      <SkeletonBox height={20} width="95%" style={{ marginBottom: 8 }} />
      <SkeletonBox height={20} width="80%" style={{ marginBottom: 36 }} />
      <SkeletonBox height={360} radius={12} style={{ marginBottom: 36 }} />
      {[95, 88, 92, 75, 90, 60, 85, 70].map((w, i) => (
        <SkeletonBox key={i} height={16} width={`${w}%`} style={{ marginBottom: 12 }} />
      ))}
    </div>
  );
}
