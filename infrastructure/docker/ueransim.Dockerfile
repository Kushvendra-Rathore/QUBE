FROM ubuntu:22.04 AS builder

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    cmake \
    git \
    libsctp-dev \
    lksctp-tools \
    iproute2 \
 && git clone --depth 1 --branch v3.2.6 https://github.com/aligungr/UERANSIM.git /opt/UERANSIM \
 && make -C /opt/UERANSIM -j"$(nproc)"

FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    iproute2 \
    iputils-ping \
    libsctp1 \
    lksctp-tools \
    net-tools \
    curl \
 && rm -rf /var/lib/apt/lists/*

COPY --from=builder /opt/UERANSIM/build/nr-gnb /usr/local/bin/nr-gnb
COPY --from=builder /opt/UERANSIM/build/nr-ue /usr/local/bin/nr-ue
COPY --from=builder /opt/UERANSIM/build/nr-cli /usr/local/bin/nr-cli
COPY --from=builder /opt/UERANSIM/build/nr-binder /usr/local/bin/nr-binder

WORKDIR /etc/ueransim
CMD ["nr-gnb", "-c", "/etc/ueransim/gnb.yaml"]
