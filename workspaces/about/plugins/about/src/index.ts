// Formato raiz (colocated): o plugin do front-end novo é o default export de ".";
// as exportações antigas continuam com o mesmo nome para quem usa o front-end antigo.
export { default } from './nfs';
export { aboutPlugin, AboutPage } from './plugin';
export { default as AboutIcon } from '@mui/icons-material/InfoOutlined';
