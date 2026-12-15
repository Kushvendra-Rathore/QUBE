FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    iproute2 \
    iptables \
    net-tools \
    iputils-ping \
    software-properties-common \
 && add-apt-repository -y ppa:open5gs/latest \
 && apt-get update \
 && apt-get install -y --no-install-recommends open5gs \
 && rm -rf /var/lib/apt/lists/*

# Ensure default config & log directories exist
RUN mkdir -p /etc/open5gs /var/log/open5gs

CMD ["open5gs-nrfd", "-c", "/etc/open5gs/nrf.yaml"]
