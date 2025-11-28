
"use client";

import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection } from 'firebase/firestore';
import type { KasAccount } from '@/lib/data';
import { iconMap } from './home-content';
import { ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import { ScrollArea } from '../ui/scroll-area';
import { Skeleton } from '../ui/skeleton';

interface AccountSelectionFormProps {
    onAccountSelect: (account: KasAccount) => void;
}

export default function AccountSelectionForm({ onAccountSelect }: AccountSelectionFormProps) {
    const firestore = useFirestore();

    const kasAccountsCollection = useMemoFirebase(() => {
        if (!firestore) return null;
        return collection(firestore, 'kasAccounts');
    }, [firestore]);

    const { data: kasAccounts, isLoading } = useCollection<KasAccount>(kasAccountsCollection);
    
    const groupedAccounts = useMemo(() => {
        if (!kasAccounts) return {};
        
        const groups = kasAccounts.reduce((acc, account) => {
            const type = account.type || 'Lainnya';
            if (!acc[type]) {
                acc[type] = [];
            }
            acc[type].push(account);
            return acc;
        }, {} as Record<string, KasAccount[]>);

        return groups;

    }, [kasAccounts]);

    const accountTypes = useMemo(() => {
        const order: (keyof typeof groupedAccounts)[] = ['Bank', 'E-Wallet', 'Merchant', 'PPOB', 'Tunai'];
        const dynamicTypes = Object.keys(groupedAccounts).filter(type => !order.includes(type));
        
        const allSortedTypes = order.concat(dynamicTypes.sort()).filter(type => groupedAccounts[type]);
        
        return allSortedTypes;
    }, [groupedAccounts]);

    return (
        <div className="py-4 h-full flex flex-col">
            <p className="px-1 text-sm text-muted-foreground mb-4">Pilih akun yang saldonya ingin Anda cocokkan dengan saldo fisik/bank.</p>
            <ScrollArea className="flex-1 -mx-6 px-6">
                {isLoading && (
                    <div className="space-y-4">
                        <Skeleton className="h-16 w-full" />
                        <Skeleton className="h-16 w-full" />
                        <Skeleton className="h-16 w-full" />
                    </div>
                )}
                <div className="space-y-6">
                    {accountTypes.map((type) => (
                        <div key={type}>
                            <h2 className="text-base font-semibold text-muted-foreground mb-3">{type}</h2>
                            <div className="space-y-3">
                            {groupedAccounts[type]?.map((account) => {
                                const Icon = iconMap[account.type] || iconMap['default'];
                                return (
                                    <button 
                                        key={account.id} 
                                        onClick={() => onAccountSelect(account)} 
                                        className="w-full text-left p-3 bg-card rounded-lg border flex items-center justify-between gap-4 hover:bg-muted transition-colors"
                                    >
                                        <div className="flex-1 flex items-center gap-3">
                                            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${account.color}`}>
                                                {account.iconUrl ? <img src={account.iconUrl} alt={account.label} className="h-6 w-6 object-cover" /> : <Icon size={20} className="text-white" />}
                                            </div>
                                            <div>
                                                <p className="font-semibold text-sm">{account.label}</p>
                                                <p className="text-muted-foreground text-xs">Rp{account.balance.toLocaleString('id-ID')}</p>
                                            </div>
                                        </div>
                                        <ChevronRight size={18} className="text-muted-foreground" />
                                    </button>
                                );
                            })}
                            </div>
                        </div>
                    ))}
                </div>
            </ScrollArea>
        </div>
    )
}
