export default function RasterPreviewCard({
  title,
  subtitle,
  imageUrl
}: {
  title: string;
  subtitle: string;
  imageUrl: string | undefined;
}) {
  return (
    <article className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50">
      <div className="border-b border-zinc-200 px-4 py-3">
        <strong className="block text-sm font-semibold text-zinc-900">{title}</strong>
        <span className="mt-1 block text-xs leading-5 text-zinc-500">{subtitle}</span>
      </div>
      <div className="flex aspect-[4/3] items-center justify-center p-4">
        {imageUrl ? <img className="max-h-full max-w-full rounded-xl border border-zinc-200 bg-white" src={imageUrl} alt={title} /> : <div className="text-sm text-zinc-500">暂无图像</div>}
      </div>
    </article>
  );
}
