import {
  formatDate,
  formatMoney,
  formatQuantity,
  orNotAvailable,
} from "@/lib/format";
import type { Shipment } from "@/lib/trade-data/types";
import { EmptyState, EntityLink, Table, Td, Th, Value } from "@/components/ui/primitives";

/**
 * Shipment-level records. Unavailable fields render as N/A rather than 0 —
 * a declared value of zero and an undisclosed declared value are different
 * facts and must not look the same.
 */
export function ShipmentTable({
  shipments,
  hideBuyer = false,
  hideSupplier = false,
}: {
  shipments: Shipment[];
  hideBuyer?: boolean;
  hideSupplier?: boolean;
}) {
  if (shipments.length === 0) {
    return (
      <EmptyState
        title="No shipment records match these filters."
        description="The provider returned no shipment-level records for this combination."
        hints={["Try widening the date range", "Remove the HS code or product filter"]}
      />
    );
  }

  return (
    <Table>
      <thead>
        <tr>
          <Th>Date</Th>
          {hideBuyer ? null : <Th>Buyer</Th>}
          {hideSupplier ? null : <Th>Supplier</Th>}
          <Th>Product</Th>
          <Th>HS Code</Th>
          <Th>Origin</Th>
          <Th>Destination</Th>
          <Th align="right">Quantity</Th>
          <Th align="right">Declared Value</Th>
          <Th>Source</Th>
        </tr>
      </thead>
      <tbody>
        {shipments.map((shipment) => (
          <tr key={shipment.id} className="hover:bg-surface-muted/60">
            <Td numeric className="whitespace-nowrap">
              <Value>{formatDate(shipment.shipmentDate)}</Value>
            </Td>
            {hideBuyer ? null : (
              <Td>
                <EntityLink href={`/companies/${shipment.buyer.id}`}>
                  {shipment.buyer.legalName}
                </EntityLink>
              </Td>
            )}
            {hideSupplier ? null : (
              <Td>
                <EntityLink href={`/suppliers/${shipment.supplier.id}`}>
                  {shipment.supplier.legalName}
                </EntityLink>
              </Td>
            )}
            <Td className="max-w-xs">
              <span className="block truncate" title={shipment.productDescription}>
                {shipment.productDescription}
              </span>
              {shipment.normalizedProduct ? (
                <span className="mt-0.5 block text-[11px] text-ink-faint">
                  → {shipment.normalizedProduct}
                </span>
              ) : null}
            </Td>
            <Td numeric>
              <Value>{orNotAvailable(shipment.hsCode)}</Value>
            </Td>
            <Td>
              <Value>{orNotAvailable(shipment.originCountry?.name)}</Value>
              {shipment.portOfOrigin ? (
                <span className="block text-[11px] text-ink-faint">{shipment.portOfOrigin}</span>
              ) : null}
            </Td>
            <Td>
              <Value>{orNotAvailable(shipment.destinationCountry?.name)}</Value>
              {shipment.portOfDestination ? (
                <span className="block text-[11px] text-ink-faint">{shipment.portOfDestination}</span>
              ) : null}
            </Td>
            <Td align="right" numeric>
              <Value>{formatQuantity(shipment.quantity, shipment.quantityUnit)}</Value>
            </Td>
            <Td align="right" numeric>
              <Value>{formatMoney(shipment.declaredValue, shipment.currency)}</Value>
            </Td>
            <Td className="text-ink-faint">{shipment.provenance.source}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
