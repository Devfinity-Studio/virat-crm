import {
  pgTableCreator,
  serial,
  integer,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { products } from "./products";

export const createTable = pgTableCreator((name) => `virat-crm_${name}`);

export const productComponents = createTable(
  "product_component",
  {
    id: serial("id").primaryKey(),
    comboProductId: integer("combo_product_id")
      .references(() => products.id, { onDelete: "cascade" })
      .notNull(),
    componentProductId: integer("component_product_id")
      .references(() => products.id, { onDelete: "cascade" })
      .notNull(),
    quantityPerPack: integer("quantity_per_pack").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("product_component_combo_comp_idx").on(
      table.comboProductId,
      table.componentProductId,
    ),
    index("product_component_combo_idx").on(table.comboProductId),
    index("product_component_comp_idx").on(table.componentProductId),
  ],
);

export const productComponentsRelations = relations(
  productComponents,
  ({ one }) => ({
    comboProduct: one(products, {
      fields: [productComponents.comboProductId],
      references: [products.id],
      relationName: "comboComponents",
    }),
    componentProduct: one(products, {
      fields: [productComponents.componentProductId],
      references: [products.id],
      relationName: "componentUsedIn",
    }),
  }),
);
