REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM emebel_app;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM emebel_app;

GRANT SELECT, INSERT, UPDATE
ON TABLE public.users, public.identities, public.organizations, public.memberships
TO emebel_app;

GRANT SELECT, INSERT, UPDATE ON TABLE public.credentials TO emebel_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.identity_sessions TO emebel_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.otp_challenges TO emebel_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.identity_recovery_requests TO emebel_app;
GRANT SELECT, INSERT ON TABLE public.identity_audit_logs TO emebel_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.store_settings TO emebel_app;
GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.site_pages, public.site_page_translations
TO emebel_app;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.auth_tokens, public.external_auth_transactions, public.session
TO emebel_app;

GRANT SELECT, INSERT, UPDATE ON TABLE public.products TO emebel_app;
GRANT SELECT, INSERT, DELETE ON TABLE public.product_images TO emebel_app;
GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.product_image_uploads, public.product_image_cleanup
TO emebel_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cart_items TO emebel_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.orders TO emebel_app;
GRANT SELECT, INSERT ON TABLE public.order_items TO emebel_app;
GRANT SELECT, INSERT, DELETE ON TABLE public.wishlists TO emebel_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.reviews TO emebel_app;
GRANT SELECT, INSERT ON TABLE public.newsletters TO emebel_app;

GRANT SELECT ON TABLE public.permissions TO emebel_app;
GRANT SELECT, INSERT, DELETE ON TABLE public.role_permissions TO emebel_app;
GRANT SELECT, INSERT ON TABLE public.staff_audit_logs TO emebel_app;

GRANT USAGE
ON SEQUENCE public.users_id_seq,
            public.identities_id_seq,
            public.credentials_id_seq,
            public.permissions_id_seq,
            public.newsletters_id_seq,
            public.order_items_id_seq,
            public.orders_id_seq,
            public.cart_items_id_seq,
            public.products_id_seq,
            public.site_pages_id_seq,
            public.site_page_translations_id_seq,
            public.reviews_id_seq,
            public.wishlists_id_seq,
            public.identity_audit_logs_id_seq,
            public.staff_audit_logs_id_seq
TO emebel_app;

DO $$
DECLARE
  media_sequence record;
BEGIN
  FOR media_sequence IN
    SELECT sequences.sequence_schema, sequences.sequence_name
    FROM information_schema.sequences AS sequences
    JOIN (
      SELECT pg_get_serial_sequence(
        format('%I.%I', 'public', media_tables.table_name),
        'id'
      )::regclass AS sequence_oid
      FROM (VALUES
        ('product_images'),
        ('product_image_uploads'),
        ('product_image_cleanup')
      ) AS media_tables(table_name)
    ) AS media_sequences
      ON to_regclass(format(
        '%I.%I',
        sequences.sequence_schema,
        sequences.sequence_name
      )) = media_sequences.sequence_oid
    WHERE sequences.sequence_schema = 'public'
  LOOP
    EXECUTE format(
      'GRANT USAGE ON SEQUENCE %I.%I TO emebel_app',
      media_sequence.sequence_schema,
      media_sequence.sequence_name
    );
  END LOOP;
END
$$;
