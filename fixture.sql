-- Staging draft only. Apply against synthetic fixtures first.
begin;
create schema demo_upi;
revoke all on schema demo_upi from public,anon,authenticated;
create table demo_upi.attempt (
 ref uuid primary key default gen_random_uuid(),
 order_id integer not null references public.demo_orders(id),
 request_id uuid not null unique,
 amount_paise bigint not null check(amount_paise>0),
 currency text not null default 'INR' check(currency='INR'),
 provider text not null,
 merchant text not null,
 transaction_id text,
 bank_utr text unique check(bank_utr ~ '^[0-9]{12}$'),
 state text not null default 'pending' check(state in ('pending','submitted','verifying','verified','failed','expired','refund_pending','refunded')),
 review_required boolean not null default false,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 check(expires_at>created_at),
 check(state not in ('verified','refund_pending','refunded') or transaction_id is not null),
 unique(ref,provider,merchant),
 unique(provider,merchant,transaction_id)
);
create unique index one_active_attempt on demo_upi.attempt(order_id)
 where state not in ('failed','expired') or review_required;
create table demo_upi.receipt (
 provider text not null, merchant text not null, event_id text not null,
 ref uuid not null,
 foreign key(ref,provider,merchant) references demo_upi.attempt(ref,provider,merchant),
 payload_sha256 text not null check(payload_sha256 ~ '^[a-f0-9]{64}$'),
 outcome text not null, received_at timestamptz not null default now(),
 primary key(provider,merchant,event_id)
);
alter table demo_upi.attempt enable row level security;
alter table demo_upi.receipt enable row level security;
revoke all on all tables in schema demo_upi from public,anon,authenticated;
-- No client writes, automatic confirmation, or shipping changes.
-- Only a trusted server may supply the authenticated subject.
create function demo_upi.start_attempt(subject uuid, oid_in integer, rid uuid)
returns uuid language plpgsql security invoker set search_path=pg_catalog as $$
declare due bigint; found_ref uuid;
begin
 select o.advance::bigint * 100 into due from public.demo_orders o
 where o.id=oid_in and o.owner_id=subject and o.status='Received'
 and o.shipping->>'payment_gateway'='selfhosted'
 and o.advance>0 and o.advance<=o.total for update;
 if due is null or exists(select from public.demo_payments p where p.order_id=oid_in and p.state='paid')
 then raise exception 'order unavailable'; end if;
 select a.ref into found_ref from demo_upi.attempt a where a.request_id=rid
 and a.order_id=oid_in and a.amount_paise=due;
 if found_ref is not null then return found_ref; end if;
 insert into demo_upi.attempt(order_id, request_id,amount_paise,provider,merchant,expires_at)
 values(oid_in,rid,due,'sandbox','TEST',now()+interval '10 minutes') returning ref into found_ref;
 return found_ref;
end $$;
revoke all on function demo_upi.start_attempt(uuid,integer,uuid) from public,anon,authenticated;
commit;
