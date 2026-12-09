// Marca Queiroz Gestão: usada no login e nos painéis internos (o cliente da mesa vê só o restaurante).
/* eslint-disable @next/next/no-img-element */
export function LogoMarca({ escuro = false, size = 32 }: { escuro?: boolean; size?: number }) {
  return (
    <img
      src={escuro ? "/brand/logo-dark.svg" : "/brand/logo-light.svg"}
      alt="Queiroz Gestão"
      height={size}
      width={Math.round((size * 512) / 149)}
      style={{ height: size, width: "auto" }}
    />
  );
}
