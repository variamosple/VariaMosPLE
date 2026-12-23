# Build stage only: the image served is the nginx stage below. Node 26.15.1
# (LTS), pinned by version and by the digest of its multi-platform index, the
# same as the other VariaMos Node images; Node 16 has been out of support since
# 2023.
FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build

# Set the working directory in the container
WORKDIR /app

# update packages
RUN apk update

# # create root application folder
# WORKDIR /variamos

# copy configs to /variamos folder
COPY package*.json ./
COPY tsconfig.json ./

# Exactly the versions of the lock; the build needs no install script.
RUN npm ci --ignore-scripts

# copy source code to /variamos/src folder
COPY ./ . 
COPY .env ./ 
# compile, without source maps: they would be served to anyone, and a map
# deleted afterwards would still be named by the scripts and asset-manifest.json
RUN GENERATE_SOURCEMAP=false npm run build


# The official nginx image without root (SonarCloud docker:S6471): it runs as
# the nginx user (101), with its pid and temporary files under /tmp. Pinned by
# version and by the digest of its multi-platform index. Since nginx 1.31.7 it
# is published under nginx/, no longer under nginxinc/.
FROM nginx/nginx-unprivileged:1.31.11-alpine@sha256:7ed6972cf804e680256d3dabe6e60e74eb47ea5ca385e9bb82e49d534cc9d6c5

COPY ./etc/nginx.conf /etc/nginx/conf.d/default.conf

# Copy the built React application from the builder stage
COPY --from=build /app/build /usr/share/nginx/html

# Already the account of the image: written here so that it stays explicit
USER nginx

# Port of etc/nginx.conf, above 1024: the nginx user can listen on it
EXPOSE 3000

# Start Nginx when the container runs
CMD ["nginx", "-g", "daemon off;"]


# # check files list
# RUN ls -a

# No sense to run this after copying!!!
# RUN npm ci
# RUN npm install -g ts-node
# RUN npm run build

# EXPOSE 3000

# CMD [ "npm", "start" ]
