# Design System ATHLOS

## Fundamentos

| Token | Valor | Uso |
| --- | --- | --- |
| Obsidiana | `#0B1016` | Fundo principal |
| Grafite | `#171E26` | Superfícies e painéis |
| Azul mineral | `#344450` | Bordas e separadores |
| Cinza aço | `#91A2B4` | Texto secundário |
| Branco gelo | `#F4F6F8` | Texto principal |
| Lima | `#C5FA68` | Ações e seleção |
| Lavanda | `#B49AFF` | Sono |
| Vermelho | `#FF7777` | Frequência cardíaca |
| Azul | `#55B9FF` | Hidratação e destaques de série |
| Âmbar | `#FFB568` | Energia |
| Alerta e erro | `#F5C451`, `#FF626E` | Sinalização funcional |

Inter variável é servida localmente com fallback de sistema. Métricas usam números tabulares e unidades secundárias. Espaçamento e raios principais estão em `app/premium.css`. A imagem editorial do runner é WebP local e decorativa.

## Componentes

`app/ui/premium.tsx` concentra ícones SVG, marca, títulos, estados vazios, status, métricas, sparklines, gráficos, seletor, skeleton e diálogo nativo com opção de painel inferior. O shell em `app/area/dashboard.tsx` concentra cabeçalho e navegação. Campos, botões, calendário e cartões usam as mesmas superfícies e os mesmos estados de foco.

Os cinco destinos móveis ficam na barra inferior com safe area. Computadores usam sidebar. A opção Mais dá acesso a desempenho, recuperação, nutrição, calendário, sincronização e configurações. A seleção é registrada na URL e o foco segue para o título. A redução de movimento desativa as animações decorativas. Os gráficos também permitem leitura por seleção nativa com teclado.

## Dados

Séries exibem somente registros presentes. O eixo temporal de linhas usa as datas das amostras. O usuário pode selecionar um ponto e consultar a data, a unidade e o valor. Variações de peso são neutras. Valores ausentes aparecem como travessão ou estado vazio. Os estilos de cor não representam por si só avaliação clínica ou evolução favorável.
