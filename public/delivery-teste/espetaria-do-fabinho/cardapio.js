// Cardápio da Espetaria e Assados do Fabinho (delivery)
// Para mudar preço: troque o número em preco. Para tirar um item da tela: disponivel: false.
// Para pôr foto: salve a foto na pasta fotos/ e escreva foto: "fotos/nome-da-foto.jpg".
// Preços copiados do cardápio do bar em 20/12/2026.

const LOJA = {
  nome: "Espetaria e Assados do Fabinho",
  // Número do WhatsApp que recebe os pedidos: só números, com 55 + DDD. Ex.: "5534999999999"
  whatsapp: "",
  instagram: "assadosdofabinho",
  entrega: true,      // aceita entrega
  retirada: true,     // aceita retirar no local
  taxaEntrega: null,  // ex.: 5 para R$ 5,00. null = "a combinar no WhatsApp"
  aviso: "",          // frase curta no topo, ex.: "Aberto de terça a domingo, das 18h às 23h"
  pagamentos: ["Pix", "Dinheiro", "Cartão na entrega"],
  // Chave do caixa: com ligado: true, o pedido também entra no sistema do bar (mesa "Delivery"),
  // sai na impressora da cozinha e é recebido no caixa. Com false, vai só pelo WhatsApp.
  // No bar, o delivery só entra se existir uma mesa chamada "Delivery" (Ajustes > Mesas).
  sistemaDoBar: {
    ligado: true,
    endereco: "/api/public/delivery",
    slug: "espetaria-do-fabinho",
  },
};

const CARDAPIO = [
  {
    categoria: "Espetinhos",
    itens: [
      { nome: "Espetinho de carne", preco: 11, foto: "" },
      { nome: "Espetinho de frango com bacon", preco: 11, foto: "" },
      { nome: "Espetinho de queijo", preco: 11, foto: "" },
      { nome: "Espetinho de queijo com bacon", preco: 11, foto: "" },
      { nome: "Espetinho de cafta com queijo", preco: 11, foto: "" },
      { nome: "Espetinho de linguiça com jiló", preco: 11, foto: "" },
      { nome: "Espetinho de coração", preco: 11, foto: "" },
      { nome: "Espetinho de tulipa de frango", preco: 11, foto: "" },
      { nome: "Espetinho de romeu e julieta", preco: 11, foto: "" },
    ],
  },
  {
    categoria: "Espetinhos com acompanhamento",
    itens: [
      { nome: "Espetinho de carne + acomp.", preco: 17, desc: "Espetinho servido com acompanhamento.", foto: "" },
      { nome: "Espetinho de frango com bacon + acomp.", preco: 17, desc: "Espetinho servido com acompanhamento.", foto: "" },
      { nome: "Espetinho de queijo + acomp.", preco: 17, desc: "Espetinho servido com acompanhamento.", foto: "" },
      { nome: "Espetinho de queijo com bacon + acomp.", preco: 17, desc: "Espetinho servido com acompanhamento.", foto: "" },
      { nome: "Espetinho de cafta com queijo + acomp.", preco: 17, desc: "Espetinho servido com acompanhamento.", foto: "" },
      { nome: "Espetinho de linguiça com jiló + acomp.", preco: 17, desc: "Espetinho servido com acompanhamento.", foto: "" },
      { nome: "Espetinho de coração + acomp.", preco: 17, desc: "Espetinho servido com acompanhamento.", foto: "" },
      { nome: "Espetinho de tulipa de frango + acomp.", preco: 17, desc: "Espetinho servido com acompanhamento.", foto: "" },
      { nome: "Espetinho de romeu e julieta + acomp.", preco: 17, desc: "Espetinho servido com acompanhamento.", foto: "" },
    ],
  },
  {
    categoria: "Jantinha",
    itens: [
      { nome: "Jantinha com manta de contra filé", preco: 32, foto: "" },
      { nome: "Jantinha com espeto", preco: 27, escolher: "Espetinhos", foto: "" },
      { nome: "Manta de contra filé", preco: 17, foto: "" },
      { nome: "Manta de contra filé com acompanhamento", preco: 23, foto: "" },
    ],
  },
  {
    categoria: "Porções",
    itens: [
      { nome: "Frango a passarinho", preco: 35, foto: "" },
      { nome: "Fígado acebolado", preco: 25, foto: "" },
      { nome: "Filé de tilápia (inteira)", preco: 90, desc: "Acompanha salada de tomate e molho.", foto: "" },
      { nome: "Filé de tilápia (meia)", preco: 50, desc: "Acompanha salada de tomate e molho.", foto: "" },
      { nome: "Alcatra acebolada", preco: 70, desc: "Acompanha salada de tomate.", foto: "" },
      { nome: "Pelinha de porco temperada", preco: 25, foto: "" },
      { nome: "Batata frita (inteira)", preco: 30, foto: "" },
      { nome: "Batata frita (meia)", preco: 20, foto: "" },
      { nome: "Batata frita especial", preco: 40, desc: "Com queijo e bacon.", foto: "" },
      { nome: "Bolinho de costela", preco: 40, foto: "" },
      { nome: "Frios (inteira)", preco: 60, foto: "" },
      { nome: "Frios (meia)", preco: 35, foto: "" },
      { nome: "Palmito", preco: 25, foto: "" },
      { nome: "Jiló", preco: 25, foto: "" },
      { nome: "Amendoim", preco: 7, foto: "" },
      { nome: "Frango assado", preco: 55, foto: "" },
    ],
  },
  {
    categoria: "Guarnições",
    itens: [
      { nome: "Arroz", preco: 10, foto: "" },
      { nome: "Feijão", preco: 5, foto: "" },
      { nome: "Guariroba", preco: 20, foto: "" },
      { nome: "Maionese", preco: 20, foto: "" },
      { nome: "Feijão tropeiro", preco: 25, foto: "" },
      { nome: "Farofa", preco: 15, foto: "" },
    ],
  },
  {
    categoria: "Cervejas 600 ml",
    itens: [
      { nome: "Skol 600 ml", preco: 12, foto: "" },
      { nome: "Corona 600 ml", preco: 17, foto: "" },
      { nome: "Stella Pure Gold 600 ml", preco: 15, foto: "" },
      { nome: "Original 600 ml", preco: 14, foto: "" },
      { nome: "Spaten 600 ml", preco: 14, foto: "" },
      { nome: "Budweiser 600 ml", preco: 14, foto: "" },
      { nome: "Brahma Chopp 600 ml", preco: 13, foto: "" },
      { nome: "Antarctica Boa 600 ml", preco: 12, foto: "" },
      { nome: "Heineken 600 ml", preco: 16, foto: "" },
    ],
  },
  {
    categoria: "Cervejas long neck",
    itens: [
      { nome: "Corona long neck", preco: 10, foto: "" },
      { nome: "Corona 0.0 long neck", preco: 10, foto: "" },
      { nome: "Heineken Shot", preco: 8, foto: "" },
      { nome: "Heineken 0.0 long neck", preco: 10, foto: "" },
      { nome: "Stella Pure Gold long neck", preco: 10, foto: "" },
      { nome: "Michelob Ultra", preco: 8, foto: "" },
    ],
  },
  {
    categoria: "Cervejas lata",
    itens: [
      { nome: "Skol lata 350 ml", preco: 6, foto: "" },
      { nome: "Brahma Chopp lata 350 ml", preco: 6, foto: "" },
      { nome: "Antarctica lata 350 ml", preco: 6, foto: "" },
      { nome: "Amstel lata 350 ml", preco: 6, foto: "" },
      { nome: "Budweiser lata 350 ml", preco: 8, foto: "" },
    ],
  },
  {
    categoria: "Refrigerantes e bebidas",
    itens: [
      { nome: "Refrigerante lata", preco: 6, foto: "" },
      { nome: "Refrigerante 1 litro", preco: 10, foto: "" },
      { nome: "Refrigerante 2 litros", preco: 12, foto: "" },
      { nome: "Refrigerante 2,5 litros", preco: 15, foto: "" },
      { nome: "Água mineral", preco: 3, foto: "" },
      { nome: "Água mineral com gás", preco: 4, foto: "" },
      { nome: "Água tônica", preco: 6, foto: "" },
      { nome: "Suco Del Valle lata", preco: 6, foto: "" },
      { nome: "Suco Del Valle 1 litro", preco: 12, foto: "" },
      { nome: "Suco natural 500 ml", preco: 10, foto: "" },
      { nome: "Suco Kapo", preco: 4, foto: "" },
      { nome: "H2O", preco: 8, foto: "" },
      { nome: "Gatorade", preco: 8, foto: "" },
      { nome: "Energético Monster", preco: 13, foto: "" },
      { nome: "Energético Red Bull", preco: 13, foto: "" },
    ],
  },
  {
    categoria: "Copos",
    itens: [
      { nome: "Cu de burro", preco: 5, desc: "Copo com sal e limão", foto: "" },
    ],
  },
  {
    categoria: "Doces e balas",
    itens: [
      { nome: "Halls", preco: 3, foto: "" },
      { nome: "Trident", preco: 4, foto: "" },
    ],
  },
];
