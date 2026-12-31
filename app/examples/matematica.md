# Esponenziali e logaritmi
classe: 4M
materia: matematica
data: 20/03/2026
copie: 2
lettere: riquadro
tabella: sì

## in 2 colonne: Risolvi le seguenti equazioni e disequazioni.

- $4^x - 5 \cdot 2^x + 4 = 0$ (1 pt)
  > $t = 2^x$: $t^2 - 5t + 4 = 0$, $t = 1 \lor t = 4$. $x = 0 \lor x = 2$.
- $\log_2(x + 1) + \log_2(x - 1) = 3$ (1 pt)
  > C.E.: $x > 1$. $x^2 - 1 = 8$, $x = \pm 3$. Soluzione: $x = 3$.
- $3^{x + 1} + 3^{x - 1} = 10$ (1 pt)
  > $3^x \left(3 + \frac{1}{3}\right) = 10$, $3^x = 3$. $x = 1$.
- $\left(\dfrac{1}{2}\right)^{x^2 - 3x} \geq \dfrac{1}{16}$ (1 pt, **, no dsa)
  > Base minore di $1$: $x^2 - 3x \leq 4$. $-1 \leq x \leq 4$.

## Rispondi ai seguenti quesiti e riporta le lettere nella tabella in fondo alla verifica.

- Quale può essere l'espressione della funzione $f(x)$ rappresentata in figura? (0,5 pt, *)
  grafico: f(x) = 2^x - 2; x da -4,9 a 3,9; y da -3,4 a 3,4
  [x] $f(x) = 2^x - 2$
  [ ] $f(x) = 2^{x - 2}$
  [ ] $f(x) = 2^{-x} - 2$
  [ ] $f(x) = 2^x + 2$
  > Asintoto $y = -2$, funzione crescente, $f(1) = 0$.

- Se $\log_2 a = {n = 4..7}$, quanto vale $\log_2 (8a^2)$? (0,5 pt, **)
  [x] ${= 3 + 2n}$
  [ ] ${= 8 + 2n}$
  [ ] ${= 6n}$
  [ ] ${= 3 + n^2}$
  > $\log_2 8 + 2 \log_2 a = 3 + 2 \cdot {= n}$.

- Per quali valori di $x$ si ha $2^x \leq 3 - x$? (0,5 pt, **)
  grafico: f(x) = 2^x, g(x) = 3 - x; x da -3,9 a 4,9; y da -1,4 a 7,4
  [x] $x \leq 1$
  [ ] $x \geq 1$
  [ ] $x \leq 2$
  [=] Nessun valore di $x$
  > I grafici si incontrano in $(1, 2)$; a sinistra $f$ sta sotto $g$.

## Rispondi ai seguenti quesiti, motivando le risposte.

- Determina per quali valori del parametro $k \in \mathbb{R}$ l'equazione $4^x - 2^{x + 1} + k = 0$ ammette due soluzioni reali distinte. (1,5 pt, ***, no dsa)
  > Con $t = 2^x > 0$ l'equazione $t^2 - 2t + k = 0$ deve avere due radici positive distinte: $0 < k < 1$.

- Una tazza di caffè a $\qty{80}{\degreeCelsius}$ viene lasciata in una stanza a $\qty{20}{\degreeCelsius}$. Dopo $t$ minuti la temperatura, in gradi Celsius, è $$T(t) = 20 + 60 \cdot 2^{-t/10}.$$ Dopo quanto tempo è di $\qty{35}{\degreeCelsius}$? (1,5 pt, **)
  > $2^{-t/10} = \frac{15}{60} = 2^{-2}$: $t = 20$ minuti.

## bonus: Senza usare la calcolatrice, stabilisci quale numero è maggiore tra $\log_2 3$ e $\log_3 5$. (1 pt)
> Confronto con $\frac{3}{2}$: $\log_2 3 > \frac{3}{2}$ e $\log_3 5 < \frac{3}{2}$. È maggiore $\log_2 3$.
