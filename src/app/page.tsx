// Sistema feito sob medida para a Espetaria e Assados do Fabinho (não é SaaS):
// a raiz só leva a equipe para o login.
import { redirect } from "next/navigation";

export default function Inicio() {
  redirect("/login");
}
