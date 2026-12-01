-- Validate the actual destination whenever a photo or video is attached or moved.
-- Reviewing or processing an existing upload does not change its destination.
create function public.check_rental_media_owner() returns trigger
language plpgsql set search_path = '' as $$
declare target_owner uuid;
begin
  if new.room_id is not null then
    select owner_id into target_owner from public.rooms where id = new.room_id;
  elsif new.property_id is not null then
    select owner_id into target_owner from public.properties where id = new.property_id;
  elsif tg_table_name = 'live_feed_videos' then
    if new.myr_room_id is not null then
      select l.landlord_id into target_owner from public.myr_listing_rooms r
        join public.myr_listings l on l.id = r.listing_id where r.id = new.myr_room_id;
    else
      select landlord_id into target_owner from public.myr_listings where id = new.myr_listing_id;
    end if;
  end if;
  if target_owner is null or target_owner is distinct from new.owner_id then
    raise exception 'Media destination is not owned by this landlord' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.check_rental_media_owner() from public;
create trigger check_rental_photo_owner before insert or update of owner_id, room_id, property_id on public.live_feed_photos
  for each row execute function public.check_rental_media_owner();
create trigger check_rental_video_owner before insert or update of owner_id, room_id, property_id, myr_room_id, myr_listing_id on public.live_feed_videos
  for each row execute function public.check_rental_media_owner();
