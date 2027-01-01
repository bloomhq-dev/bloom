# One Linux computer as a cloud machine for the proof: Git, Node and an SSH file server, no sign-in.
FROM node:24-bookworm
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends socat openssh-sftp-server sudo procps >/dev/null && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /data && usermod -l dev -d /data/home -m node && groupmod -n dev node && echo 'dev ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/dev
COPY claude-stub.cjs finish.cjs /opt/
RUN printf '#!/bin/sh\nexec /usr/local/bin/node /opt/claude-stub.cjs /data/home/agent.jsonl "$@"\n' > /usr/local/bin/claude \
 && printf '#!/bin/sh\nexec /usr/local/bin/node /opt/finish.cjs\n' > /usr/local/bin/finish-job && chmod 755 /usr/local/bin/claude /usr/local/bin/finish-job
USER dev
ENV HOME=/data/home LANG=C.UTF-8
WORKDIR /data/home
