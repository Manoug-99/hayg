create or replace function public.get_site_message_inbox()
returns table (
    id uuid,
    body text,
    created_at timestamptz,
    acknowledged_at timestamptz,
    is_broadcast boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
    if auth.uid() is null then
        raise exception 'Authentication required';
    end if;

    return query
    select
        message.id,
        message.body,
        message.created_at,
        receipt.acknowledged_at,
        message.recipient_id is null
    from public.site_messages as message
    left join public.site_message_reads as receipt
        on receipt.message_id = message.id
       and receipt.user_id = auth.uid()
    where message.recipient_id is null
       or message.recipient_id = auth.uid()
    order by message.created_at desc, message.id desc
    limit 5;
end;
$function$;

create or replace function public.get_site_message_inbox_for_user(p_user_id uuid)
returns table (
    id uuid,
    body text,
    created_at timestamptz,
    acknowledged_at timestamptz,
    is_broadcast boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
    if auth.uid() is null or not public.is_site_message_admin() then
        raise exception 'Not authorized';
    end if;

    if not exists (
        select 1
        from public.profiles as profile
        where profile.id = p_user_id
    ) then
        raise exception 'Recipient not found';
    end if;

    return query
    select
        message.id,
        message.body,
        message.created_at,
        receipt.acknowledged_at,
        message.recipient_id is null
    from public.site_messages as message
    left join public.site_message_reads as receipt
        on receipt.message_id = message.id
       and receipt.user_id = p_user_id
    where message.recipient_id is null
       or message.recipient_id = p_user_id
    order by message.created_at desc, message.id desc
    limit 5;
end;
$function$;

create or replace function public.delete_site_message(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
    if auth.uid() is null or not public.is_site_message_admin() then
        raise exception 'Not authorized';
    end if;

    delete from public.site_messages as message
    where message.id = p_message_id;

    if not found then
        raise exception 'Message not found';
    end if;
end;
$function$;

revoke all on function public.get_site_message_inbox() from public, anon, authenticated;
revoke all on function public.get_site_message_inbox_for_user(uuid) from public, anon, authenticated;
revoke all on function public.delete_site_message(uuid) from public, anon, authenticated;

grant execute on function public.get_site_message_inbox() to authenticated;
grant execute on function public.get_site_message_inbox_for_user(uuid) to authenticated;
grant execute on function public.delete_site_message(uuid) to authenticated;
