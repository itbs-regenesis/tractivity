'use client';

import { OutletsPanel } from '@/components/master/outlets-panel';
import { PricesPanel } from '@/components/master/prices-panel';
import { ProductsPanel } from '@/components/master/products-panel';
import { UsersPanel } from '@/components/master/users-panel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { id as t } from '@/lib/i18n/id';

export function MasterData({ currentUserId }: { currentUserId: string }) {
  return (
    <Tabs defaultValue="products" className="gap-4">
      <div className="overflow-x-auto">
        <TabsList>
          <TabsTrigger value="products">{t.master.tabs.products}</TabsTrigger>
          <TabsTrigger value="outlets">{t.master.tabs.outlets}</TabsTrigger>
          <TabsTrigger value="users">{t.master.tabs.users}</TabsTrigger>
          <TabsTrigger value="prices">{t.master.tabs.prices}</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="products">
        <ProductsPanel />
      </TabsContent>
      <TabsContent value="outlets">
        <OutletsPanel />
      </TabsContent>
      <TabsContent value="users">
        <UsersPanel currentUserId={currentUserId} />
      </TabsContent>
      <TabsContent value="prices">
        <PricesPanel />
      </TabsContent>
    </Tabs>
  );
}
