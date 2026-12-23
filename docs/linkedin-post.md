# Post drafts

> Attach a 30 to 60 second video: a race, a pit stop (key B) with the backstage panel open,
> and the mechanics' terminal beside it. Without a video, use `docs/img/backstage.png` first.

## Português

Construí um jogo de corrida para entender Kafka, RabbitMQ e concorrência. 🏁

No Blackout Horizon, você dirige por uma cidade 3D no navegador e corre contra 10 carros controlados pelo servidor. O jogo é o cenário; o estudo está no que acontece por trás:

🧵 Cada adversário roda na própria thread, em Java. Só ela altera o carro; as outras leem uma "foto" imutável dele.

📒 Durante a corrida, cada carro informa posição e velocidade cerca de 10 vezes por segundo. Isso vai para o Kafka, e dois programas leem o mesmo histórico: um remonta a classificação, o outro procura atalhos e velocidades impossíveis.

🔧 O pit stop é uma tarefa no RabbitMQ. Um mecânico pega o pedido, troca os pneus e responde. Se falhar, o pedido volta à fila; se falhar de novo, vai para uma fila separada, para análise.

🔍 Um painel dentro do jogo mostra o caminho das mensagens enquanto você corre.

O que mais me ensinou foi medir. Simulei 500 carros enviando dados a um sistema lento:
• sem fila, cada envio esperava quase meio segundo
• com fila, a espera sumiu, mas o sistema continuou gravando cerca de 9 mil eventos em 10 segundos, e o excesso foi descartado

A fila absorve picos. Ela não aumenta a capacidade.

Um jogo desse tamanho não precisa de Kafka e RabbitMQ juntos. Usei os dois para comparar, na prática, um histórico que pode ser relido e uma fila de tarefas.

Stack: Java, Spring Boot, Angular, Three.js, Kafka, RabbitMQ e Docker. Projeto de estudo, guiado por especificações e feito com apoio de IA.

Código: https://github.com/maria-axe/java-mensageria-corrida

#java #springboot #kafka #rabbitmq #angular

## English

I built a racing game to understand Kafka, RabbitMQ and concurrency. 🏁

In Blackout Horizon you drive around a 3D city in the browser and race 10 cars controlled by the server. The game is the setting; the study is what happens behind it:

🧵 Each rival runs in its own thread, in Java. Only that thread changes the car; the others read an immutable snapshot of it.

📒 During a race, every car reports its position and speed about 10 times per second. This goes to Kafka, where two programs read the same history: one rebuilds the standings, the other looks for shortcuts and impossible speeds.

🔧 A pit stop is a task in RabbitMQ. A mechanic takes the request, changes the tyres and replies. If it fails, the request goes back to the queue; if it fails again, it goes to a separate queue, for analysis.

🔍 A panel inside the game shows the path of the messages while you race.

Measuring taught me the most. I simulated 500 cars sending data to a slow system:
• with no queue, each send waited almost half a second
• with a queue, the wait was gone, but the system still stored about 9 thousand events in 10 seconds, and the excess was dropped

A queue absorbs peaks. It does not add capacity.

A game this size does not need both Kafka and RabbitMQ. I used both to compare, in practice, a history you can read again and a queue of tasks.

Stack: Java, Spring Boot, Angular, Three.js, Kafka, RabbitMQ and Docker. A study project, driven by specs and built with AI support.

Code: https://github.com/maria-axe/java-mensageria-corrida

#java #springboot #kafka #rabbitmq #angular
