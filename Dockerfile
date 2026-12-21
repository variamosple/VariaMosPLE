# Build stage only: the image served is the nginx stage below, which does not
# change. Node 26.15.1 (LTS), pinned by version and by the digest of its
# multi-platform index, the same as the other VariaMos Node images; Node 16 has
# been out of support since 2023. The build gives the same files as on Node 16.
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
# compile
RUN npm run build


# Use a lightweight Nginx image as a base image for the production environment
FROM nginx:alpine

COPY ./etc/nginx.conf /etc/nginx/conf.d/default.conf

# Copy the built React application from the builder stage
COPY --from=build /app/build /usr/share/nginx/html

# Expose port 80 to the outside world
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
