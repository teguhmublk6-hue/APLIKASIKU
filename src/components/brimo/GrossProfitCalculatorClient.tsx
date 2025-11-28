"use client";

import { useEffect, useMemo, useState } from 'react';
import { useFirestore } from '@/firebase';
import { collection, query, where, getDocs, Timestamp, addDoc, doc, setDoc } from 'firebase/firestore';
import { startOfDay, endOfDay, format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { ArrowLeft, Calendar as CalendarIcon, Save, History, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { ScrollArea } from '../ui/scroll-area';
import type { DateRange } from 'react-day-picker';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface GrossProfitCalculatorClientProps {
  onDone: () => void;
}

const formatToRupiah = (value: number | string | undefined | null): string => {
  if (value === null || value === undefined || value === '' || (typeof value === 'string' && value.trim() === '-')) return '';
  const num = Number(String(value).replace(/[^0-9-]/g, ''));
  if (isNaN(num)) return '';
  const isNegative = num < 0;
  return `${isNegative ? '-Rp ' : 'Rp '}${Math.abs(num).toLocaleString('id-ID')}`;
};

const parseRupiah = (value: string | undefined | null): number => {
  if (!value) return 0;
  const sanitized = value.toString().replace(/[^0-9-]/g, '');
  if (sanitized === '' || sanitized === '-') return 0;
  return Number(sanitized);
};

export default function GrossProfitCalculatorClient({ onDone }: GrossProfitCalculatorClientProps) {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [isLoading, setIsLoading] = useState(true);
  const [grossProfitBrilink, setGrossProfitBrilink] = useState(0);
  const [grossProfitPPOB, setGrossProfitPPOB] = useState(0);
  const [posGrossProfitInput, setPosGrossProfitInput] = useState('');
  const [existingDocId, setExistingDocId] = useState<string | null>(null);
  const [isHistoryVisible, setIsHistoryVisible] = useState(false);
  const [historyRange, setHistoryRange] = useState<DateRange | undefined>({ from: startOfDay(new Date()), to: endOfDay(new Date()) });
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyItems, setHistoryItems] = useState<Array<{ id: string; date: Date; brilink: number; ppob: number; pos: number; total: number }>>([]);

  const posGrossProfit = parseRupiah(posGrossProfitInput);
  const totalGrossProfit = grossProfitBrilink + grossProfitPPOB + posGrossProfit;

  useEffect(() => {
    const fetchProfits = async () => {
      if (!firestore || !selectedDate) return;
      setIsLoading(true);

      const dateFrom = Timestamp.fromDate(startOfDay(selectedDate));
      const dateTo = Timestamp.fromDate(endOfDay(selectedDate));

      let brilinkTotal = 0;
      let ppobTotal = 0;

      const brilinkCollections = ['customerTransfers', 'customerWithdrawals', 'customerTopUps', 'customerEmoneyTopUps', 'customerVAPayments', 'edcServices', 'customerKJPWithdrawals'];
      const ppobCollections = ['ppobTransactions', 'ppobPlnPostpaid', 'ppobPdam', 'ppobBpjs', 'ppobWifi', 'ppobPaketTelpon'];

      for (const col of brilinkCollections) {
        const q = query(collection(firestore, col), where('date', '>=', dateFrom), where('date', '<=', dateTo));
        const snapshot = await getDocs(q);
        snapshot.forEach(d => {
          const data = d.data() as any;
          brilinkTotal += (data.netProfit ?? data.serviceFee ?? 0);
        });
      }

      for (const col of ppobCollections) {
        const q = query(collection(firestore, col), where('date', '>=', dateFrom), where('date', '<=', dateTo));
        const snapshot = await getDocs(q);
        snapshot.forEach(d => {
          const data = d.data() as any;
          ppobTotal += (data.profit ?? data.netProfit ?? 0);
        });
      }

      setGrossProfitBrilink(brilinkTotal);
      setGrossProfitPPOB(ppobTotal);

      const calcQuery = query(collection(firestore, 'grossProfitCalculations'), where('date', '>=', dateFrom), where('date', '<=', dateTo));
      const calcSnapshot = await getDocs(calcQuery);
      if (!calcSnapshot.empty) {
        let latestDoc = calcSnapshot.docs[0];
        let latestTs = ((latestDoc.data().date as any)?.toDate?.() as Date | undefined)?.getTime() || 0;
        calcSnapshot.forEach(docSnap => {
          const data = docSnap.data();
          const ts = ((data.date as any)?.toDate?.() as Date | undefined)?.getTime() || 0;
          if (ts > latestTs) {
            latestDoc = docSnap;
            latestTs = ts;
          }
        });
        setExistingDocId(latestDoc.id);
        const data = latestDoc.data() as any;
        setPosGrossProfitInput(String(data.posGrossProfit || 0));
      } else {
        setExistingDocId(null);
        setPosGrossProfitInput('');
      }

      setIsLoading(false);
    };

    fetchProfits();
  }, [firestore, selectedDate]);

  useEffect(() => {
    const fetchHistory = async () => {
      if (!firestore || !historyRange?.from) return;
      setIsHistoryLoading(true);
      try {
        const dateFrom = Timestamp.fromDate(startOfDay(historyRange.from));
        const dateTo = Timestamp.fromDate(historyRange.to ? endOfDay(historyRange.to) : endOfDay(historyRange.from));
        const q = query(collection(firestore, 'grossProfitCalculations'), where('date', '>=', dateFrom), where('date', '<=', dateTo));
        const snapshot = await getDocs(q);
        const items: Array<{ id: string; date: Date; brilink: number; ppob: number; pos: number; total: number }> = [];
        snapshot.forEach(docSnap => {
          const d = docSnap.data() as any;
          const dt = (d.date && typeof (d.date as any)?.toDate === 'function') ? (d.date as any).toDate() : new Date(d.date);
          items.push({ id: docSnap.id, date: dt, brilink: Number(d.grossProfitBrilink || 0), ppob: Number(d.grossProfitPPOB || 0), pos: Number(d.posGrossProfit || 0), total: Number(d.totalGrossProfit || 0) });
        });
        items.sort((a, b) => b.date.getTime() - a.date.getTime());
        setHistoryItems(items);
      } catch (e) {
        console.error('Error fetching gross profit history:', e);
      } finally {
        setIsHistoryLoading(false);
      }
    };
    if (isHistoryVisible) {
      fetchHistory();
    }
  }, [firestore, historyRange, isHistoryVisible]);

  const handleSave = async () => {
    if (!firestore) return;
    toast({ title: 'Menyimpan...', description: 'Kalkulasi laba kotor disimpan.' });
    const payload = {
      date: selectedDate,
      grossProfitBrilink,
      grossProfitPPOB,
      posGrossProfit,
      totalGrossProfit,
    };
    try {
      if (existingDocId) {
        const ref = doc(firestore, 'grossProfitCalculations', existingDocId);
        await setDoc(ref, payload, { merge: true });
      } else {
        await addDoc(collection(firestore, 'grossProfitCalculations'), payload);
      }
      toast({ title: 'Sukses', description: 'Kalkulasi tersimpan.' });
      onDone();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Gagal Menyimpan', description: e?.message || 'Terjadi kesalahan.' });
    }
  };

  return (
    <div className="h-full flex flex-col bg-background">
      <header className="p-4 flex items-center gap-4 border-b">
        <Button variant="ghost" size="icon" onClick={onDone}>
          <ArrowLeft />
        </Button>
        <div className="flex-1">
          <h1 className="text-lg font-semibold">{isHistoryVisible ? 'Riwayat Laba Kotor' : 'Kalkulasi Total Laba Kotor'}</h1>
          {!isHistoryVisible && (
            <p className="text-xs text-muted-foreground">
              {format(selectedDate, 'EEEE, dd MMMM yyyy', { locale: idLocale })}
            </p>
          )}
        </div>
        {!isHistoryVisible ? (
          <div className="flex items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button id="date" variant="outline" className={cn('justify-start text-left font-normal')}>
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {format(selectedDate, 'LLL dd, y')}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={selectedDate} onSelect={(d) => d && setSelectedDate(d)} initialFocus />
              </PopoverContent>
            </Popover>
            <Button variant="outline" size="sm" onClick={() => setIsHistoryVisible(true)}>
              <History className="mr-2 h-4 w-4" /> Riwayat
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button id="date-range" variant="outline" className={cn('justify-start text-left font-normal')}>
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {historyRange?.from ? (
                    historyRange.to ? (
                      <>
                        {format(historyRange.from, 'LLL dd, y')} - {format(historyRange.to, 'LLL dd, y')}
                      </>
                    ) : (
                      format(historyRange.from, 'LLL dd, y')
                    )
                  ) : (
                    'Pilih rentang tanggal'
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="range" numberOfMonths={1} selected={historyRange} onSelect={setHistoryRange} initialFocus />
              </PopoverContent>
            </Popover>
            <Button variant="outline" size="sm" onClick={() => setIsHistoryVisible(false)}>Kembali ke Form</Button>
          </div>
        )}
      </header>

      {!isHistoryVisible ? (
        <>
          <ScrollArea className="flex-1">
            <div className="p-6 space-y-6">
              {isLoading ? (
                <Skeleton className="h-48 w-full" />
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between items-center"><span>Total Laba BRILink</span> <span className="font-medium">{formatToRupiah(grossProfitBrilink)}</span></div>
                    <div className="flex justify-between items-center"><span>Total Laba PPOB</span> <span className="font-medium">{formatToRupiah(grossProfitPPOB)}</span></div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">Laba Kotor POS (Manual)</label>
                      <Input type="text" value={formatToRupiah(posGrossProfitInput)} onChange={(e) => setPosGrossProfitInput(e.target.value)} onFocus={(e) => e.target.select()} onBlur={(e) => setPosGrossProfitInput(formatToRupiah(parseRupiah(e.target.value)))} className="text-base" />
                    </div>
                    <div className="flex justify-between items-center font-bold border-t pt-2"><span>TOTAL LABA KOTOR</span> <span>{formatToRupiah(totalGrossProfit)}</span></div>
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>
          <div className="p-4 border-t">
            <Button className="w-full" onClick={handleSave} disabled={isLoading}><Save className="mr-2" size={16}/>Simpan Kalkulasi</Button>
          </div>
        </>
      ) : (
        <div className="flex-1 overflow-auto">
          <div className="p-4">
            {isHistoryLoading ? (
              <div className="px-4 space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : historyItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full py-20 text-center">
                <CalendarIcon size={48} strokeWidth={1} className="text-muted-foreground mb-4" />
                <p className="font-semibold">Belum Ada Riwayat</p>
                <p className="text-sm text-muted-foreground">Tidak ada kalkulasi untuk rentang tanggal yang dipilih.</p>
              </div>
            ) : (
              <Table className="text-sm whitespace-nowrap">
                <TableHeader className="sticky top-0 bg-background z-10">
                  <TableRow>
                    <TableHead className="w-[40px] py-2">No</TableHead>
                    <TableHead className="py-2">Tanggal</TableHead>
                    <TableHead className="text-right py-2">BRILink</TableHead>
                    <TableHead className="text-right py-2">PPOB</TableHead>
                    <TableHead className="text-right py-2">POS</TableHead>
                    <TableHead className="text-right py-2">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {historyItems.map((item, index) => (
                    <TableRow key={item.id}>
                      <TableCell className="py-2">{index + 1}</TableCell>
                      <TableCell className="py-2">{format(item.date, 'EEEE, dd/MM/yy', { locale: idLocale })}</TableCell>
                      <TableCell className="text-right py-2">{formatToRupiah(item.brilink)}</TableCell>
                      <TableCell className="text-right py-2">{formatToRupiah(item.ppob)}</TableCell>
                      <TableCell className="text-right py-2">{formatToRupiah(item.pos)}</TableCell>
                      <TableCell className="text-right py-2 font-bold">{formatToRupiah(item.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
