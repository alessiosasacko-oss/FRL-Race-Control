import Link from "next/link";

export type TabItem = {
  label: string;
  href: string;
  active?: boolean;
  count?: number;
};

/** Segmented broadcast switch (e.g. Fahrer / Teams). */
export default function Tabs({
  items,
  label = "Ansicht auswählen",
}: {
  items: TabItem[];
  label?: string;
}) {
  return (
    <nav aria-label={label} className="segmented">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className="segmented-item"
        >
          {item.label}
          {item.count !== undefined ? (
            <span className="segmented-count">{item.count}</span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
