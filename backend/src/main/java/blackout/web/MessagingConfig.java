package blackout.web;

import blackout.backstage.Backstage;
import blackout.messaging.KafkaPublisher;
import blackout.messaging.SendQueue;
import blackout.pits.RabbitPit;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The pieces every race shares. Spring creates one of each, hands them to whoever asks in the
 * constructor, and closes them at the end in the opposite order: the queue before Kafka.
 */
@Configuration
public class MessagingConfig {
    private static final int QUEUE_CAPACITY = 1000;

    @Bean
    Backstage backstage() {
        return new Backstage();
    }

    @Bean
    KafkaPublisher kafkaPublisher(Backstage backstage) {
        return new KafkaPublisher(backstage);
    }

    /** A single thread delivers, so the events keep their order. */
    @Bean
    SendQueue sendQueue(KafkaPublisher kafka) {
        return new SendQueue(QUEUE_CAPACITY, 1, kafka);
    }

    @Bean
    RabbitPit rabbitPit(Backstage backstage) {
        return new RabbitPit(backstage);
    }
}
