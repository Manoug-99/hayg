create or replace function public.get_site_messages_for_admin(
    p_filter text,
    p_user_id uuid default null
)
returns table (
    id uuid,
    body text,
    created_at timestamptz,
    acknowledged_at timestamptz,
    is_broadcast boolean,
    recipient_id uuid,
    recipient_name text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
    if auth.uid() is null or public.is_site_message_admin() is distinct from true then
        raise exception 'Not authorized';
    end if;

    if p_filter is null or p_filter not in ('all', 'user', 'broadcast') then
        raise exception 'Invalid message filter';
    end if;

    if p_filter = 'user' then
        if p_user_id is null then
            raise exception 'Recipient is required';
        end if;

        if not exists (
            select 1
            from public.profiles as profile
            where profile.id = p_user_id
        ) then
            raise exception 'Recipient not found';
        end if;
    end if;

    return query
    select
        message.id,
        message.body,
        message.created_at,
        receipt.acknowledged_at,
        message.recipient_id is null,
        message.recipient_id,
        profile.full_name
    from public.site_messages as message
    left join public.site_message_reads as receipt
        on receipt.message_id = message.id
       and receipt.user_id = case
            when p_filter = 'user' then p_user_id
            else message.recipient_id
       end
    left join public.profiles as profile
        on profile.id = message.recipient_id
    where p_filter = 'all'
       or (p_filter = 'broadcast' and message.recipient_id is null)
       or (
            p_filter = 'user'
            and (message.recipient_id is null or message.recipient_id = p_user_id)
       )
    order by message.created_at desc, message.id desc;
end;
$function$;

revoke all on function public.get_site_messages_for_admin(text, uuid) from public, anon, authenticated;
grant execute on function public.get_site_messages_for_admin(text, uuid) to authenticated;
