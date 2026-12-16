import TableLoading from "@/components/ui/TableLoading";

export default function Loading() {
  return <TableLoading label="Live-Daten werden geladen" chips={3} rows={12} hero={false} />;
}
