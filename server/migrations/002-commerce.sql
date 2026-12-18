-- Run in one transaction. Existing booking references and guest bills stay intact.
SET LOCAL search_path TO hotel, public;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS order_data jsonb;
ALTER TABLE requests ADD COLUMN IF NOT EXISTS register_key text;
CREATE UNIQUE INDEX IF NOT EXISTS order_request_key ON requests(register_key) WHERE register_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS order_receipts(
  id text PRIMARY KEY, order_id text NOT NULL REFERENCES requests, amount integer NOT NULL CHECK(amount>0),
  method text NOT NULL CHECK(method IN ('cash','wallet','card')), actor_id text NOT NULL,
  request_key text UNIQUE NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE order_receipts ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON order_receipts TO hotel_runtime;
DROP POLICY IF EXISTS receipt_read ON order_receipts;
CREATE POLICY receipt_read ON order_receipts FOR SELECT USING(duty() IN ('system','owner','manager','accounts','restaurant','reception'));
DROP POLICY IF EXISTS receipt_insert ON order_receipts;
CREATE POLICY receipt_insert ON order_receipts FOR INSERT WITH CHECK(duty()='system');
DROP POLICY IF EXISTS desk_orders_read ON requests;
CREATE POLICY desk_orders_read ON requests FOR SELECT USING(kind='dining' AND duty() IN ('owner','manager','accounts','restaurant','reception'));
INSERT INTO settings(id,data) VALUES ('sales','{"online":true,"desk":true,"dining":true,"rules":[],"version":1}') ON CONFLICT DO NOTHING;
-- Legacy dining requests already hold the original charge. Do not reprice them against today's menu.
UPDATE requests SET order_data=jsonb_build_object('channel','room','customer','','note','','lines',
  jsonb_build_array(jsonb_build_object('item','','name',message,'quantity',1,'unit',charge)),
  'subtotal',charge,'service',0,'tax',0,'total',charge,'version',1)
WHERE kind='dining' AND order_data IS NULL;

