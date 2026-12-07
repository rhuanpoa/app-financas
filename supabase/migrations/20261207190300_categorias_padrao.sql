-- Categorias padrão (as mesmas das telas em design/), criadas para cada usuário novo.

create function public.criar_categorias_padrao()
returns trigger
language plpgsql
security definer -- precisa inserir para o usuário recém-criado, que ainda não tem sessão
set search_path = ''
as $$
begin
  insert into public.categorias (user_id, nome, tipo, cor)
  values
    (new.id, 'Alimentação', 'despesa', '#FF8A5B'),
    (new.id, 'Moradia',     'despesa', '#4C8DFF'),
    (new.id, 'Transporte',  'despesa', '#B58CFF'),
    (new.id, 'Lazer',       'despesa', '#3DD68C'),
    (new.id, 'Saúde',       'despesa', '#F5D547'),
    (new.id, 'Educação',    'despesa', '#5CC8F0'),
    (new.id, 'Outros',      'despesa', '#9AA3B2'),
    (new.id, 'Salário',     'receita', '#3DD68C'),
    (new.id, 'Freelance',   'receita', '#5CC8F0'),
    (new.id, 'Rendimentos', 'receita', '#F5D547'),
    (new.id, 'Vendas',      'receita', '#4C8DFF'),
    (new.id, 'Outros',      'receita', '#9AA3B2');
  return new;
end;
$$;

-- Função de trigger: ninguém deve chamá-la diretamente pela API.
revoke execute on function public.criar_categorias_padrao() from public, anon, authenticated;

create trigger ao_criar_usuario_categorias
  after insert on auth.users
  for each row execute function public.criar_categorias_padrao();
