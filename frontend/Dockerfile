FROM node:20-alpine

WORKDIR /app
COPY package.json .
RUN npm install # Install React + TypeScript + Vite
COPY . .
CMD ["npm", "run", "dev"]
