-- Se a categoria não for encontrada (não existe ou é de outro usuário e o RLS esconde),
-- deixa a FK composta rejeitar com foreign_key_violation em vez de uma mensagem confusa.
create or replace function public.validar_tipo_categoria()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  tipo_registro text;
  tipo_cat text;
begin
  if new.categoria_id is null then
    return new;
  end if;

  if tg_table_name = 'parcelamentos' then
    tipo_registro := 'despesa';
  else
    tipo_registro := new.tipo::text;
  end if;

  select c.tipo::text into tipo_cat
  from public.categorias c
  where c.id = new.categoria_id;

  if tipo_cat is not null and tipo_cat <> tipo_registro then
    raise exception 'Categoria de % não pode ser usada em %', tipo_cat, tipo_registro
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
