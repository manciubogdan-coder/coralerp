
import React, { useState, useEffect } from "react";
import { useInventoryType } from "@/context/inventory-type";
import { useInventoryData } from "@/hooks/use-inventory-data";
import { useAggregatedStock } from "@/hooks/use-aggregated-stock";
import { InventoryToolbar } from "@/components/inventory/InventoryToolbar";
import { InventoryViewOptions } from "@/components/inventory/InventoryViewOptions";
import InventoryTable from "@/components/InventoryTable";
import { TransferHistory } from "@/components/inventory/TransferHistory";
import { ReceptionHistory } from "@/components/inventory/ReceptionHistory";
import { DailyStockGroupView } from "@/components/inventory/DailyStockGroupView";
import { DailyLotConsumption } from "@/components/inventory/DailyLotConsumption";
import DailyStockQuality from "@/components/inventory/DailyStockQuality";
import { StockCountManagement } from "@/components/inventory/StockCountManagement";
import { TuburiFolieStock } from "@/components/inventory/TuburiFolieStock";
import HusePaleti from "@/components/inventory/HusePaleti";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import PrereceptieView from "@/components/inventory/PrereceptieView";
import IncomingGoodsPage from "@/pages/IncomingGoodsPage";
import WarehouseFleetMap from "@/components/fleet/WarehouseFleetMap";
import LabelPrintOrders from "@/components/inventory/LabelPrintOrders";

const InventoryManagement = () => {
  const { inventoryType } = useInventoryType();
  const [activeTab, setActiveTab] = useState("all");
  const [viewMode, setViewMode] = useState<"inventory" | "transfers" | "receptions" | "daily-stock" | "daily-consumption" | "daily-quality" | "inventar" | "tuburi" | "fleet" | "label-orders">("inventory");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (inventoryType !== "etichete" && viewMode === "label-orders") setViewMode("inventory");
  }, [inventoryType, viewMode]);
  
  const { 
    inventory,
    loading,
    suppliers,
    products,
    manufacturers,
    crateTypes,
    fetchInventory
  } = useInventoryData();
  
  // Apply date filtering before aggregation
  const filteredInventory = inventory.filter(item => {
    if (!item.receipt_date) return activeTab === "all";
    
    const receiptDate = new Date(item.receipt_date);
    const now = new Date();
    
    switch (activeTab) {
      case "today":
        return receiptDate.toDateString() === now.toDateString();
      case "week":
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        return receiptDate >= weekAgo;
      case "month":
        const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        return receiptDate >= monthAgo;
      case "all":
      default:
        return true;
    }
  });

  const { aggregatedData, groupBy, setGroupBy } = useAggregatedStock(filteredInventory);
  
  // Debug pentru produsul "test"
  useEffect(() => {
    const testProducts = filteredInventory.filter(item => item.name && item.name.toLowerCase().includes('test'));
    console.log(`InventoryManagement - Found ${testProducts.length} test products in filteredInventory:`, testProducts);
    
    const testAggregated = aggregatedData.filter(item => item.name && item.name.toLowerCase().includes('test'));
    console.log(`InventoryManagement - Found ${testAggregated.length} test products in aggregatedData:`, testAggregated);
  }, [filteredInventory, aggregatedData]);

  const handleTransferReturned = () => {
    console.log("Transfer returned, refreshing all data");
    fetchInventory();
    setRefreshKey(prev => prev + 1);
  };

  const handleAnyDataChange = () => {
    console.log("Data changed, refreshing all tabs");
    fetchInventory();
    setRefreshKey(prev => prev + 1);
  };

  return (
    <div className="p-2 md:p-4">
      <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-3 mb-4">
        <h2 className="text-lg md:text-xl font-semibold">
          Stoc Depozit 
          <span className="text-xs md:text-sm font-normal text-muted-foreground">
            ({inventoryType === 'ambalaje' ? 'Ambalaje' : inventoryType === 'etichete' ? 'Etichete' : 'Materii Prime'})
          </span>
        </h2>
        <InventoryToolbar
          onTransferComplete={handleAnyDataChange}
          products={products}
          suppliers={suppliers}
          manufacturers={manufacturers}
          crateTypes={crateTypes}
        />
      </div>

      <Tabs 
        value={viewMode} 
        onValueChange={(value) => setViewMode(value as typeof viewMode)}
        className="mb-4"
      >
        <TabsList className="flex w-full overflow-x-auto gap-1 h-auto p-1">
          <TabsTrigger value="inventory" className="flex-shrink-0 text-xs md:text-sm">Stoc Curent</TabsTrigger>
          {inventoryType === "etichete" && <TabsTrigger value="label-orders" className="flex-shrink-0 text-xs md:text-sm">Comenzi pe parteneri</TabsTrigger>}
          <TabsTrigger value="transfers" className="flex-shrink-0 text-xs md:text-sm">Istoric Transferuri</TabsTrigger>
          <TabsTrigger value="prereceptie" className="flex-shrink-0 text-xs md:text-sm">Prerecepție</TabsTrigger>
          <TabsTrigger value="incoming" className="flex-shrink-0 text-xs md:text-sm">Marfă de primit</TabsTrigger>
          <TabsTrigger value="fleet" className="flex-shrink-0 text-xs md:text-sm">Hartă camioane</TabsTrigger>
          <TabsTrigger value="receptions" className="flex-shrink-0 text-xs md:text-sm">Istoric Recepții</TabsTrigger>
          <TabsTrigger value="daily-stock" className="flex-shrink-0 text-xs md:text-sm">Stoc Început Zi</TabsTrigger>
          <TabsTrigger value="daily-quality" className="flex-shrink-0 text-xs md:text-sm">Stoc Zilnic Calitate</TabsTrigger>
          <TabsTrigger value="daily-consumption" className="flex-shrink-0 text-xs md:text-sm">Consum Zilnic pe Loturi</TabsTrigger>
          <TabsTrigger value="inventar" className="flex-shrink-0 text-xs md:text-sm">Inventar</TabsTrigger>
          {inventoryType === 'materii-prime' && (
            <TabsTrigger value="huse" className="flex-shrink-0 text-xs md:text-sm">Huse paleți</TabsTrigger>
          )}
          {inventoryType === 'ambalaje' && (
            <TabsTrigger value="tuburi" className="flex-shrink-0 text-xs md:text-sm">Role / Tuburi folie</TabsTrigger>
          )}
        </TabsList>

        
        <TabsContent value="inventory">
          <InventoryViewOptions
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            groupBy={groupBy}
            setGroupBy={setGroupBy}
          />
          <div className="bg-white rounded-lg shadow-md">
            <InventoryTable 
              inventory={aggregatedData}
              showExportButton={true}
              defaultShowEmptyItems={true}
              suppliers={suppliers.reduce((acc, supplier) => ({ ...acc, [supplier.id]: supplier }), {})}
              products={products.reduce((acc, product) => ({ ...acc, [product.id]: product }), {})}
              manufacturers={manufacturers.reduce((acc, manufacturer) => ({ ...acc, [manufacturer.id]: manufacturer }), {})}
              crateTypes={crateTypes.reduce((acc, crateType) => ({ ...acc, [crateType.id]: crateType }), {})}
            />
          </div>
        </TabsContent>
        
        {inventoryType === "etichete" && (
          <TabsContent value="label-orders">
            <LabelPrintOrders />
          </TabsContent>
        )}

        <TabsContent value="transfers">
          <div className="bg-white rounded-lg shadow-md p-4">
            <h3 className="text-lg font-medium mb-4">Istoric Transferuri Gestiune</h3>
            <TransferHistory key={refreshKey} onTransferReturned={handleTransferReturned} />
          </div>
        </TabsContent>
        
        <TabsContent value="incoming">
          <IncomingGoodsPage />
        </TabsContent>
        <TabsContent value="fleet">
          <WarehouseFleetMap />
        </TabsContent>

        <TabsContent value="prereceptie">
          <div className="bg-white rounded-lg shadow-md p-4">
            <PrereceptieView key={refreshKey} />
          </div>
        </TabsContent>

        <TabsContent value="receptions">
          <div className="bg-white rounded-lg shadow-md p-4">
            <h3 className="text-lg font-medium mb-4">Istoric Recepții</h3>
            <ReceptionHistory key={refreshKey} />
          </div>
        </TabsContent>
        
        <TabsContent value="daily-stock">
          <div className="bg-white rounded-lg shadow-md p-4 print:p-0 print:shadow-none">
            <h3 className="text-lg font-medium mb-4 print:text-sm print:mb-2">Stoc Început Zi</h3>
            <DailyStockGroupView key={refreshKey} />
          </div>
        </TabsContent>

        <TabsContent value="daily-quality">
          <div className="bg-white rounded-lg shadow-md p-4">
            <h3 className="text-lg font-medium mb-4">Stoc Zilnic Calitate</h3>
            <DailyStockQuality key={refreshKey} />
          </div>
        </TabsContent>
        
        <TabsContent value="daily-consumption">
          <div className="bg-white rounded-lg shadow-md p-4">
            <h3 className="text-lg font-medium mb-4">Consum Zilnic pe Loturi</h3>
            <DailyLotConsumption key={refreshKey} />
          </div>
        </TabsContent>

        <TabsContent value="inventar">
          <div className="bg-white rounded-lg shadow-md p-4">
            <StockCountManagement key={refreshKey} />
          </div>
        </TabsContent>
        {inventoryType === 'materii-prime' && (
          <TabsContent value="huse">
            <div className="bg-card rounded-lg shadow-md p-4"><HusePaleti zona="depozit_mp" /></div>
          </TabsContent>
        )}
        {inventoryType === 'ambalaje' && (
          <TabsContent value="tuburi">
            <div className="bg-white rounded-lg shadow-md p-4">
              <TuburiFolieStock key={refreshKey} />
            </div>
          </TabsContent>
        )}
      </Tabs>

    </div>
  );
};

export default InventoryManagement;
