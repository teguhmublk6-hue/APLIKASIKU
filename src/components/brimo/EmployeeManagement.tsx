
"use client";

import { useState } from 'react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, doc } from 'firebase/firestore';
import type { Employee } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Plus, Edit, Trash2, User, Users } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import EmployeeForm from './EmployeeForm';
import DeleteEmployeeDialog from './DeleteEmployeeDialog';
import { deleteDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { useToast } from '@/hooks/use-toast';

export default function EmployeeManagement() {
  const firestore = useFirestore();
  const { toast } = useToast();
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [employeeToDelete, setEmployeeToDelete] = useState<Employee | null>(null);

  const employeesCollection = useMemoFirebase(() => {
    return collection(firestore, 'employees');
  }, [firestore]);

  const { data: employees, isLoading } = useCollection<Employee>(employeesCollection);

  const handleAdd = () => {
    setSelectedEmployee(null);
    setIsFormOpen(true);
  };

  const handleEdit = (employee: Employee) => {
    setSelectedEmployee(employee);
    setIsFormOpen(true);
  };

  const handleDelete = (employee: Employee) => {
    setEmployeeToDelete(employee);
    setIsDeleteDialogOpen(true);
  };

  const confirmDelete = () => {
    if (employeeToDelete && firestore) {
      const docRef = doc(firestore, 'employees', employeeToDelete.id);
      deleteDocumentNonBlocking(docRef);
      toast({ title: "Berhasil", description: `Karyawan ${employeeToDelete.name} telah dihapus.` });
    }
    setIsDeleteDialogOpen(false);
    setEmployeeToDelete(null);
  };
  
  if (isFormOpen) {
    return <EmployeeForm employee={selectedEmployee} onDone={() => setIsFormOpen(false)} />;
  }

  return (
    <div className="py-4 h-full flex flex-col">
        <div className="space-y-2 mb-4">
            <Button onClick={handleAdd} className="w-full">
                <Plus size={16} className="mr-2" />
                Tambah Karyawan
            </Button>
        </div>
        <p className="px-1 text-sm font-semibold mb-2 text-muted-foreground">Daftar Karyawan</p>
        <ScrollArea className="flex-1 -mx-4 px-4">
          {isLoading && (
            <div className="space-y-3 pr-4">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
            </div>
          )}
          <div className="space-y-3 pr-4">
            {employees?.map((employee) => (
              <div key={employee.id} className="flex items-center justify-between p-3 bg-card-foreground/5 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center bg-muted">
                    <User size={20} className="text-muted-foreground" />
                  </div>
                  <div>
                    <p className="font-semibold">{employee.name}</p>
                    <p className="text-sm text-muted-foreground">{employee.position}</p>
                    <p className="text-xs text-primary font-medium">{employee.salaryType}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" onClick={() => handleEdit(employee)}>
                      <Edit size={16} />
                    </Button>
                    <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => handleDelete(employee)}>
                      <Trash2 size={16} />
                    </Button>
                </div>
              </div>
            ))}
             {!isLoading && (!employees || employees.length === 0) && (
                <div className="text-center py-16 text-muted-foreground flex flex-col items-center gap-4">
                    <Users size={40} strokeWidth={1} />
                    <p>Belum ada data karyawan.</p>
                </div>
            )}
          </div>
        </ScrollArea>
        <DeleteEmployeeDialog
            isOpen={isDeleteDialogOpen}
            onClose={() => setIsDeleteDialogOpen(false)}
            onConfirm={confirmDelete}
            employeeName={employeeToDelete?.name}
        />
    </div>
  );
}
