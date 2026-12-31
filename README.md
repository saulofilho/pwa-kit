# pwa-kit

Transforma os sites do portfolio em apps que instalam e abrem sem internet. Cada repositório recebe dois arquivos gerados (`sw.js` e `pwa.js`) e continua funcionando sozinho.

## Usar

1. Descreva o app em `apps.json`: `name` é o endereço em saulofilho.github.io, `root` é a pasta publicada (padrão: a raiz), `skip` tira o que o app não usa, `pages` são as páginas a testar, `fonts` é opcional.
2. Se usa Google Fonts: `node fonts.mjs <pasta>` e aponte as páginas para o `fonts.css` local.
3. Sem ícones: `../.venv/bin/python icons.py <pasta>` desenha todos a partir do favicon (`icon` no `apps.json`).
4. Sem manifesto: `python3 head.py <pasta>` escreve o manifesto e as linhas do `<head>` (`manifest` no `apps.json`).
5. `node build.mjs <pasta>` e `node test.mjs <pasta> --shots <pasta de imagens>`, que também fotografa em tamanho de celular.

O manifesto precisa de `id`, ícones de 192 e 512 e um `maskable` à parte (o desenho dentro de 80% do centro).

## Manter

- Mudou o conteúdo de um arquivo: não precisa refazer nada. Com internet, vale sempre o site, e a cópia se renova.
- Entrou, saiu ou mudou de nome um arquivo: rode `node build.mjs <pasta>`. `node build.mjs --check` diz quem está desatualizado.

## Por que assim

- Todos os sites dividem o mesmo endereço. Cada cache começa com o nome do app, e cada app só apaga o que é seu. O teste abre todos juntos para conferir.
- Em localhost o `pwa.js` não faz nada; `?sw` no endereço liga.
- Com a rede travada, a cópia guardada abre depois de 4 segundos.

## Arquivos pesados e mídia

- `"lazy"`: padrão de arquivos pesados demais para guardar de uma vez. Cada um fica guardado depois da primeira vez que é aberto (as páginas da ESTANTE).
- `"pieces"`: para apps com `<video>` ou `<audio>`, que pedem o arquivo aos pedaços. Sem isso o Safari não toca a cópia offline.
