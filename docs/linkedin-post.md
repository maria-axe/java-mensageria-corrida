# Post draft

> Attach a short video of the race with the backstage panel open.

To study messaging and concurrency, I built Blackout Horizon, a racing game. 🏁

Every car is a source of events:
• each bot drives in its own thread (Java)
• telemetry goes to Kafka, where two readers use the same data in different ways
• a pit stop is a task in RabbitMQ, with several mechanics, a retry and a dead letter queue
• a panel shows the path of each message while the race goes on

What struck me most: putting a queue in front of a slow system removed the sender's
wait, but did not increase capacity. A queue absorbs peaks, not permanent excess.

Stack: Java, Spring Boot, Angular, Three.js, Kafka, RabbitMQ and Docker.
Spec-driven development, with AI support.

Code: https://github.com/maria-axe/java-mensageria-corrida

#java #kafka #rabbitmq #angular #learning
