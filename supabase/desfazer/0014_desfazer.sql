-- Desfaz a 0014 (áreas da cozinha, estoque e configuração da nota). Apaga o estoque e a configuração da nota.
-- Só use se for voltar o sistema para a versão de antes.
begin;
drop trigger if exists estoque_item on public.order_items;
drop trigger if exists estoque_pedido on public.orders;
drop trigger if exists estoque_ficha on public.fichas;
drop function if exists app.trg_estoque_item(), app.trg_estoque_pedido(), app.trg_estoque_ficha();
drop function if exists public.estoque_salvar(uuid, uuid, text, text, numeric, numeric, jsonb), public.estoque_movimentar(uuid, uuid, text, numeric, text), public.estoque_apagar(uuid, uuid);
drop function if exists app.estoque_mexer(uuid, uuid, numeric, text);
drop table if exists public.estoque_mesas_movs, public.estoque_mesas_receitas, public.estoque_mesas_itens, public.nfce_config;
drop function if exists public.pegar_area_para_imprimir(uuid, text, int, boolean), public.areas_cozinha(uuid), app.area_do_produto(uuid);
alter table public.orders drop column if exists areas_impressas;
alter table public.categories drop column if exists area_cozinha;
commit;
