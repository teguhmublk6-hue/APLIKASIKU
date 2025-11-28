
"use client";

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where, getDocs, Timestamp, doc } from 'firebase/firestore';
import type { Employee } from '@/lib/data';
import type { PayrollData } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Download, Loader2, ChevronLeft, ChevronRight } from 'lucide-react';
import { format, startOfMonth, endOfMonth, subMonths, addMonths } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { produce } from 'immer';

const formatToRupiah = (value: number | string | undefined | null): string => {
  if (value === null || value === undefined || value === '' || isNaN(Number(value))) return '';
  const num = Number(value);
  const isNegative = num < 0;
  return `${isNegative ? '-Rp ' : 'Rp '}${Math.abs(num).toLocaleString('id-ID')}`;
};

const parseRupiah = (value: string | undefined | null): number => {
  if (!value) return 0;
  return Number(String(value).replace(/[^0-9]/g, ''));
};

interface ProcessPayrollProps {
  onDone: () => void;
}

export default function ProcessPayroll({ onDone }: ProcessPayrollProps) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [payrollData, setPayrollData] = useState<PayrollData[]>([]);

  const { data: employees } = useCollection<Employee>(useMemoFirebase(() => collection(firestore, 'employees'), [firestore]));

  const getPeriodForMonth = (month: Date) => {
    const prevMonth = subMonths(month, 1);
    const startDate = new Date(prevMonth.getFullYear(), prevMonth.getMonth(), 25);
    const endDate = new Date(month.getFullYear(), month.getMonth(), 24);
    return { startDate, endDate };
  };

  const { startDate, endDate } = getPeriodForMonth(currentMonth);
  const periodId = format(currentMonth, 'yyyy-MM');
  const periodTitle = format(currentMonth, 'MMMM yyyy', { locale: idLocale });

  const fetchData = useCallback(async () => {
    if (!firestore || !employees) return;
    setIsLoading(true);

    try {
      let monthlyTotals = {
        totalWages: 0,
        totalRevenue: 0,
        totalCompensation: 0
      };

      const initialPayrollData = employees.map(emp => {
        const baseSalary = emp.salaryType === 'Karyawan' ? monthlyTotals.totalWages : monthlyTotals.totalRevenue;
        const transportAllowance = emp.salaryType === 'Kepala Cabang' ? monthlyTotals.totalCompensation : 0;
        
        return {
          employeeId: emp.id,
          employeeName: emp.name,
          employeePosition: emp.position,
          salaryType: emp.salaryType,
          baseSalary,
          transportAllowance,
          mealAllowance: 0,
          bonus: 0,
          otherDeductions: 0,
          leaveDeductions: 0, // Will be calculated later
        };
      });

      setPayrollData(initialPayrollData);

    } catch (error) {
      console.error("Error fetching payroll data:", error);
      toast({ variant: 'destructive', title: 'Error', description: 'Gagal memuat data penggajian.' });
    } finally {
      setIsLoading(false);
    }
  }, [firestore, employees, periodId, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleInputChange = (employeeId: string, field: keyof PayrollData, value: string) => {
    setPayrollData(
      produce(draft => {
        const item = draft.find(d => d.employeeId === employeeId);
        if (item) {
          (item as any)[field] = parseRupiah(value);
        }
      })
    );
  };
  
  return (
    <div className="h-full flex flex-col bg-background">
      <header className="p-4 flex items-center gap-4 border-b">
        <div className="flex items-center justify-center flex-1">
          <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(prev => subMonths(prev, 1))}><ChevronLeft /></Button>
          <h1 className="text-lg font-semibold text-center w-40">{periodTitle}</h1>
          <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(prev => addMonths(prev, 1))}><ChevronRight /></Button>
        </div>
      </header>

      <div className="flex-1 overflow-auto p-4">
        {isLoading ? (
            <p>Loading...</p>
        ) : (
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Karyawan</TableHead>
                        <TableHead>Gaji/Revenue</TableHead>
                        <TableHead>Uang Makan</TableHead>
                        <TableHead>Bonus</TableHead>
                        <TableHead>Potongan</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {payrollData.map(data => (
                        <TableRow key={data.employeeId}>
                            <TableCell>
                                <p className="font-semibold">{data.employeeName}</p>
                                <p className="text-xs text-muted-foreground">{data.employeePosition}</p>
                            </TableCell>
                            <TableCell>{formatToRupiah(data.baseSalary)}</TableCell>
                            <TableCell>
                                <Input type="text" className="h-8" value={formatToRupiah(data.mealAllowance)} onChange={e => handleInputChange(data.employeeId, 'mealAllowance', e.target.value)} />
                            </TableCell>
                             <TableCell>
                                <Input type="text" className="h-8" value={formatToRupiah(data.bonus)} onChange={e => handleInputChange(data.employeeId, 'bonus', e.target.value)} disabled={data.salaryType === 'Kepala Cabang'}/>
                            </TableCell>
                             <TableCell>
                                <Input type="text" className="h-8" value={formatToRupiah(data.otherDeductions)} onChange={e => handleInputChange(data.employeeId, 'otherDeductions', e.target.value)} />
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        )}
      </div>
      
       <div className="p-4 border-t">
        <Button className="w-full">
          Proses Gaji
        </Button>
      </div>
    </div>
  );
}
