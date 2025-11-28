"use client";

import { useEffect, useMemo, useState } from "react";
import { useFirestore, useCollection, useMemoFirebase } from "@/firebase";
import { collection, query, where, getDocs, Timestamp } from "firebase/firestore";
import { startOfMonth, endOfMonth, eachDayOfInterval, startOfDay, endOfDay, format } from "date-fns";
import { id as idLocale } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { ScrollArea } from "../ui/scroll-area";
import { cn } from "@/lib/utils";
import type { KasAccount } from "@/lib/data";
import { Download, ArrowLeft } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type Row = {
  date: Date;
  grossProfit: number;
  expenditures: number;
  compensation: number;
  rentalCost: number;
  wages: number;
  nettProfit: number;
  revenue: number;
};

type CostItem = {
  date: Date;
  description: string;
  source: string;
  amount: number;
};

const COMP_DEFAULT = 10000;
const RENT_DEFAULT = 70000;
const WAGE_DEFAULT = 100000;

const formatToRupiah = (value: number | string | undefined | null): string => {
  if (value === null || value === undefined || value === "") return "Rp 0";
  const num = Number(String(value).replace(/[^0-9-]/g, ""));
  if (isNaN(num)) return "Rp 0";
  const isNegative = num < 0;
  return `${isNegative ? "-Rp " : "Rp "}${Math.abs(num).toLocaleString("id-ID")}`;
};

const parseRupiah = (value: string | undefined | null): number => {
  if (!value) return 0;
  const sanitized = value.toString().replace(/[^0-9-]/g, "");
  if (sanitized === "" || sanitized === "-") return 0;
  return Number(sanitized);
};

export default function MonthlyProfitRecapClient({ onDone }: { onDone: () => void }) {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [selectedMonth, setSelectedMonth] = useState<Date>(new Date());
  const [isLoading, setIsLoading] = useState(true);
  const [rows, setRows] = useState<Row[]>([]);
  const [detailItemsByDay, setDetailItemsByDay] = useState<Record<string, CostItem[]>>({});
  const [isDownloading, setIsDownloading] = useState(false);

  const periodFrom = startOfMonth(selectedMonth);
  const periodTo = endOfMonth(selectedMonth);

  const kasAccountsCollection = useMemoFirebase(() => collection(firestore, "kasAccounts"), [firestore]);
  const { data: kasAccounts } = useCollection<KasAccount>(kasAccountsCollection);

  const dayKey = (d: Date) => format(d, "yyyy-MM-dd");

  const recomputeRow = (r: Row): Row => {
    const nett = r.grossProfit - (r.expenditures + r.compensation + r.rentalCost + r.wages);
    const revenue = Math.round(nett / 2);
    return { ...r, nettProfit: nett, revenue };
  };

  useEffect(() => {
    const load = async () => {
      if (!firestore) return;
      setIsLoading(true);

      try {
        const tsFrom = Timestamp.fromDate(startOfDay(periodFrom));
        const tsTo = Timestamp.fromDate(endOfDay(periodTo));

        const days = eachDayOfInterval({ start: periodFrom, end: periodTo });
        const grossMap: Record<string, number> = {};
        const expMap: Record<string, number> = {};
        const detailMap: Record<string, CostItem[]> = {};

        const gpQuery = query(collection(firestore, "grossProfitCalculations"), where("date", ">=", tsFrom), where("date", "<=", tsTo));
        const gpSnap = await getDocs(gpQuery);
        gpSnap.forEach(d => {
          const data: any = d.data();
          const dt: Date = (data.date as any)?.toDate ? (data.date as any).toDate() : new Date(data.date);
          const key = dayKey(dt);
          const total = Number(data.totalGrossProfit || 0);
          const prev = grossMap[key] || 0;
          grossMap[key] = Math.max(prev, total);
        });

        const drQuery = query(collection(firestore, "dailyReports"), where("date", ">=", tsFrom), where("date", "<=", tsTo));
        const drSnap = await getDocs(drQuery);
        drSnap.forEach(d => {
          const data: any = d.data();
          const dt: Date = (data.date as any)?.toDate ? (data.date as any).toDate() : new Date(data.date);
          const key = dayKey(dt);
          expMap[key] = Number(data.operationalCosts || 0);
        });

        try {
          const settlementsQuery = query(collection(firestore, "settlements"), where("date", ">=", tsFrom), where("date", "<=", tsTo));
          const settlementsSnap = await getDocs(settlementsQuery);
          settlementsSnap.forEach(s => {
            const data: any = s.data();
            const dt: Date = (data.date as any)?.toDate ? (data.date as any).toDate() : new Date(data.date);
            const key = dayKey(dt);
            const fee = Number(data.mdrFee || 0);
            if (fee > 0) {
              detailMap[key] = detailMap[key] || [];
              detailMap[key].push({ date: dt, description: `Biaya MDR Settlement`, source: "Settlement", amount: fee });
            }
          });
        } catch (e: any) {
          toast({ variant: "destructive", title: "Gagal memuat settlement", description: e?.message || "Periksa indeks Firestore" });
        }

        if (kasAccounts && kasAccounts.length > 0) {
          const feeCategories = ["operational", "operational_fee", "transfer_fee"];
          for (const acc of kasAccounts) {
            try {
              const tQuery = query(
                collection(firestore, "kasAccounts", acc.id, "transactions"),
                where("category", "in", feeCategories),
                where("date", ">=", tsFrom.toDate().toISOString()),
                where("date", "<=", tsTo.toDate().toISOString())
              );
              const tSnap = await getDocs(tQuery);
              tSnap.forEach(t => {
                const data: any = t.data();
                const dt = new Date(data.date);
                const key = dayKey(dt);
                const amt = Number(data.amount || 0);
                detailMap[key] = detailMap[key] || [];
                detailMap[key].push({ date: dt, description: String(data.name || "Biaya"), source: `Akun ${acc.label}`, amount: amt });
              });
            } catch (e: any) {
              toast({ variant: "destructive", title: "Gagal memuat transaksi biaya", description: e?.message || "Periksa indeks Firestore" });
            }
          }
        }

        const nextRows: Row[] = days.map(d => {
          const key = dayKey(d);
          const gross = grossMap[key] || 0;
          const expItems = detailMap[key] || [];
          const expFallback = expItems.reduce((s, it) => s + it.amount, 0);
          const exp = expMap[key] ?? expFallback;
          const base: Row = {
            date: d,
            grossProfit: gross,
            expenditures: exp,
            compensation: COMP_DEFAULT,
            rentalCost: RENT_DEFAULT,
            wages: WAGE_DEFAULT,
            nettProfit: 0,
            revenue: 0
          };
          return recomputeRow(base);
        });

        Object.keys(detailMap).forEach(k => {
          detailMap[k].sort((a, b) => a.date.getTime() - b.date.getTime());
        });

        setRows(nextRows);
        setDetailItemsByDay(detailMap);
      } catch (e: any) {
        toast({ variant: "destructive", title: "Gagal memuat rekap", description: e?.message || "Terjadi kesalahan" });
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, [firestore, periodFrom, periodTo, kasAccounts]);

  const setCell = (index: number, field: keyof Pick<Row, "compensation" | "rentalCost" | "wages">, value: string) => {
    setRows(prev => {
      const next = [...prev];
      const num = parseRupiah(value);
      next[index] = recomputeRow({ ...next[index], [field]: num });
      return next;
    });
  };

  const totalRow = useMemo(() => {
    const sum = (fn: (r: Row) => number) => rows.reduce((s, r) => s + fn(r), 0);
    const gross = sum(r => r.grossProfit);
    const exp = sum(r => r.expenditures);
    const comp = sum(r => r.compensation);
    const rent = sum(r => r.rentalCost);
    const wage = sum(r => r.wages);
    const nett = gross - (exp + comp + rent + wage);
    const revenue = Math.round(nett / 2);
    return { gross, exp, comp, rent, wage, nett, revenue };
  }, [rows]);

  const handleDownloadPDF = async () => {
    if (rows.length === 0) return;
    setIsDownloading(true);
    const { default: jsPDF } = await import("jspdf");
    const { default: autoTable } = await import("jspdf-autotable");
    const doc = new jsPDF();

    doc.setFontSize(16);
    doc.text("Rekap Keuntungan Bulanan", 14, 15);
    doc.setFontSize(10);
    doc.text(format(periodFrom, "MMMM yyyy", { locale: idLocale }), 14, 22);

    const head1 = [["No", "Hari/Tanggal", "Gross Profit", "Expenditures", "Compensation", "Rental Cost", "Wages", "Nett Profit", "Revenue"]];
    const body1: any[] = rows.map((r, i) => [
      i + 1,
      format(r.date, "EEEE, dd/MM/yy", { locale: idLocale }),
      formatToRupiah(r.grossProfit),
      formatToRupiah(r.expenditures),
      formatToRupiah(r.compensation),
      formatToRupiah(r.rentalCost),
      formatToRupiah(r.wages),
      formatToRupiah(r.nettProfit),
      formatToRupiah(r.revenue)
    ]);

    autoTable(doc, {
      head: head1,
      body: body1,
      startY: 30,
      theme: "grid",
      headStyles: { fillColor: [22, 160, 133] },
      styles: { fontSize: 8 },
      columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" }, 8: { halign: "right" } },
      didDrawPage: data => {
        const y = data.cursor?.y || 0;
        doc.setFontSize(10);
        doc.text("Total Bulanan:", 14, y + 10);
        doc.setFontSize(10);
        doc.text(
          `Gross ${formatToRupiah(totalRow.gross)} | Exp ${formatToRupiah(totalRow.exp)} | Comp ${formatToRupiah(totalRow.comp)} | Rent ${formatToRupiah(totalRow.rent)} | Wages ${formatToRupiah(totalRow.wage)} | Nett ${formatToRupiah(totalRow.nett)} | Revenue ${formatToRupiah(totalRow.revenue)}`,
          14,
          y + 16
        );
      }
    });

    doc.addPage();
    doc.setFontSize(14);
    doc.text("Rincian Biaya Operasional (Expenditures)", 14, 15);
    doc.setFontSize(9);
    doc.text("Dengan subtotal per hari", 14, 21);

    const head2 = [["No", "Tanggal", "Waktu", "Deskripsi", "Sumber", "Jumlah"]];
    const body2: any[] = [];

    const keys = Object.keys(detailItemsByDay).sort();
    let counter = 1;
    keys.forEach(k => {
      const items = detailItemsByDay[k] || [];
      const subtotal = items.reduce((s, it) => s + it.amount, 0);
      if (items.length === 0) {
        const d = new Date(k);
        body2.push([
          counter++,
          format(d, "dd/MM/yy", { locale: idLocale }),
          "-",
          "Tidak ada item rinci",
          "-",
          formatToRupiah(subtotal)
        ]);
      } else {
        items.forEach(it => {
          body2.push([
            counter++,
            format(it.date, "dd/MM/yy", { locale: idLocale }),
            format(it.date, "HH:mm"),
            it.description,
            it.source,
            formatToRupiah(it.amount)
          ]);
        });
      }
      body2.push([
        "",
        "",
        "",
        `Subtotal (${k})`,
        "",
        formatToRupiah(subtotal)
      ]);
    });

    autoTable(doc, {
      head: head2,
      body: body2,
      startY: 30,
      theme: "grid",
      headStyles: { fillColor: [22, 160, 133] },
      styles: { fontSize: 8 },
      columnStyles: { 5: { halign: "right" } }
    });

    const pdfOutput = doc.output("datauristring");
    const pdfWindow = window.open();
    if (pdfWindow) {
      pdfWindow.document.write(`<iframe width='100%' height='100%' src='${pdfOutput}'></iframe>`);
    } else {
      alert("Gagal membuka jendela baru. Mohon izinkan pop-up untuk situs ini.");
    }

    setIsDownloading(false);
  };

  return (
    <div className="h-full flex flex-col bg-background">
      <header className="p-4 space-y-4 border-b bg-background z-20">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={onDone}><ArrowLeft /></Button>
          <div className="flex-1">
            <h1 className="text-lg font-semibold">Rekap Keuntungan Bulanan</h1>
            <p className="text-xs text-muted-foreground">{format(periodFrom, "MMMM yyyy", { locale: idLocale })}</p>
          </div>
          <Button variant="outline" size="sm" onClick={handleDownloadPDF} disabled={isDownloading || isLoading}>{isDownloading ? "Menyimpan..." : "PDF"}</Button>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button id="month" variant={"outline"} className={cn("w-full justify-start text-left font-normal")}>{format(selectedMonth, "MMMM yyyy", { locale: idLocale })}</Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar mode="single" selected={selectedMonth} onSelect={d => d && setSelectedMonth(d)} initialFocus />
          </PopoverContent>
        </Popover>
      </header>
      <ScrollArea className="flex-1 -mx-4 px-4">
        {isLoading ? (
          <div className="p-4 space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full py-20 text-center">
            <p className="font-semibold">Belum Ada Laporan</p>
            <p className="text-sm text-muted-foreground">Tidak ada data untuk bulan yang dipilih.</p>
          </div>
        ) : (
          <Table className="text-sm whitespace-nowrap">
            <TableHeader className="sticky top-0 bg-background z-10">
              <TableRow>
                <TableHead className="w-[40px] py-2">No</TableHead>
                <TableHead className="py-2">Hari/Tanggal</TableHead>
                <TableHead className="text-right py-2">Gross Profit</TableHead>
                <TableHead className="text-right py-2">Expenditures</TableHead>
                <TableHead className="text-right py-2">Compensation</TableHead>
                <TableHead className="text-right py-2">Rental Cost</TableHead>
                <TableHead className="text-right py-2">Wages</TableHead>
                <TableHead className="text-right py-2">Nett Profit</TableHead>
                <TableHead className="text-right py-2">Revenue</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={dayKey(r.date)}>
                  <TableCell className="py-2">{i + 1}</TableCell>
                  <TableCell className="py-2">{format(r.date, "EEEE, dd/MM/yy", { locale: idLocale })}</TableCell>
                  <TableCell className="text-right py-2">{formatToRupiah(r.grossProfit)}</TableCell>
                  <TableCell className="text-right py-2">{formatToRupiah(r.expenditures)}</TableCell>
                  <TableCell className="text-right py-2"><Input value={formatToRupiah(rows[i].compensation)} onChange={(e) => setCell(i, "compensation", e.target.value)} /></TableCell>
                  <TableCell className="text-right py-2"><Input value={formatToRupiah(rows[i].rentalCost)} onChange={(e) => setCell(i, "rentalCost", e.target.value)} /></TableCell>
                  <TableCell className="text-right py-2"><Input value={formatToRupiah(rows[i].wages)} onChange={(e) => setCell(i, "wages", e.target.value)} /></TableCell>
                  <TableCell className="text-right py-2 font-bold">{formatToRupiah(r.nettProfit)}</TableCell>
                  <TableCell className="text-right py-2">{formatToRupiah(r.revenue)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow className="font-bold bg-muted/50">
                <TableCell colSpan={2}>Total Bulanan</TableCell>
                <TableCell className="text-right py-2">{formatToRupiah(totalRow.gross)}</TableCell>
                <TableCell className="text-right py-2">{formatToRupiah(totalRow.exp)}</TableCell>
                <TableCell className="text-right py-2">{formatToRupiah(totalRow.comp)}</TableCell>
                <TableCell className="text-right py-2">{formatToRupiah(totalRow.rent)}</TableCell>
                <TableCell className="text-right py-2">{formatToRupiah(totalRow.wage)}</TableCell>
                <TableCell className="text-right py-2">{formatToRupiah(totalRow.nett)}</TableCell>
                <TableCell className="text-right py-2">{formatToRupiah(totalRow.revenue)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        )}
      </ScrollArea>
    </div>
  );
}
