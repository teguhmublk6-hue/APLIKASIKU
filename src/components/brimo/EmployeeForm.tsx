
"use client";

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useFirestore } from '@/firebase';
import { collection, doc } from 'firebase/firestore';
import type { Employee } from '@/lib/types';
import { EmployeeFormSchema } from '@/lib/types';
import type * as z from 'zod';
import { setDocumentNonBlocking, addDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { useEffect, useState } from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2 } from 'lucide-react';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group';

interface EmployeeFormProps {
  employee: Employee | null;
  onDone: () => void;
}

type EmployeeFormValues = z.infer<typeof EmployeeFormSchema>;

export default function EmployeeForm({ employee, onDone }: EmployeeFormProps) {
  const firestore = useFirestore();
  const [isSaving, setIsSaving] = useState(false);

  const form = useForm<EmployeeFormValues>({
    resolver: zodResolver(EmployeeFormSchema),
    defaultValues: {
      name: employee?.name || '',
      position: employee?.position || '',
      salaryType: employee?.salaryType || 'Karyawan',
    },
  });

  useEffect(() => {
    if (employee) {
        form.reset({
            name: employee.name,
            position: employee.position,
            salaryType: employee.salaryType,
        });
    }
  }, [employee, form]);

  const onSubmit = (values: EmployeeFormValues) => {
    setIsSaving(true);

    if (employee) {
      // Update
      const docRef = doc(firestore, 'employees', employee.id);
      setDocumentNonBlocking(docRef, values, { merge: true });
    } else {
      // Create
      const collectionRef = collection(firestore, 'employees');
      addDocumentNonBlocking(collectionRef, values);
    }
    
    // Simulate save time and close
    setTimeout(() => {
      setIsSaving(false);
      onDone();
    }, 500);
  };
  
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 flex flex-col h-full">
        <ScrollArea className="flex-1 -mx-6 px-6">
            <div className="space-y-4 pt-4 pb-6">
                <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>Nama Lengkap</FormLabel>
                    <FormControl>
                        <Input placeholder="Masukkan nama karyawan" {...field} />
                    </FormControl>
                    <FormMessage />
                    </FormItem>
                )}
                />
                <FormField
                control={form.control}
                name="position"
                render={({ field }) => (
                    <FormItem>
                    <FormLabel>Jabatan/Posisi</FormLabel>
                    <FormControl>
                        <Input placeholder="cth: Staff Operasional" {...field} />
                    </FormControl>
                    <FormMessage />
                    </FormItem>
                )}
                />
                <FormField
                  control={form.control}
                  name="salaryType"
                  render={({ field }) => (
                    <FormItem className="space-y-3">
                      <FormLabel>Tipe Gaji</FormLabel>
                      <FormControl>
                        <RadioGroup
                          onValueChange={field.onChange}
                          defaultValue={field.value}
                          className="flex flex-col space-y-1"
                        >
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="Karyawan" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Karyawan (berdasarkan total Wages)
                            </FormLabel>
                          </FormItem>
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="Kepala Cabang" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Kepala Cabang (berdasarkan Revenue)
                            </FormLabel>
                          </FormItem>
                        </RadioGroup>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
            </div>
        </ScrollArea>
        <div className="flex gap-2 pt-0 pb-4 border-t border-border -mx-6 px-6 pt-4">
            <Button type="button" variant="outline" onClick={onDone} className="w-full" disabled={isSaving}>
                Batal
            </Button>
            <Button type="submit" className="w-full" disabled={isSaving}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isSaving ? "Menyimpan..." : "Simpan"}
            </Button>
        </div>
      </form>
    </Form>
  );
}
