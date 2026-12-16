import { makeStyles } from "@mui/styles";
import { Theme } from '@mui/material/styles';

export const useModalStyles = makeStyles((theme: Theme) => ({
   modalOnBlur:{
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
   },
   modalContent:{
    backgroundColor: theme?.palette?.background?.default ?? '#fff',
    backdropFilter: 'blur(13.5px)',
    '-webkit-backdrop-filter':'blur(13.5px)',
    width: '60%',
    height: '80%',
    padding: '1rem',
    borderRadius: '8px',
    border: `1px solid ${theme?.palette?.background?.paper ?? '#fff'}`,
    overflowY:'auto'
   },
   modalHeader:{
    width: '100%',
    padding: '.8rem',
    borderBottom: `2px solid ${theme?.palette?.divider ?? 'rgba(0, 0, 0, 0.12)'}`
   },
   subtitle:{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: '.4rem',
    marginTop: '.5rem',
    '& time':{
        fontWeight: 'bold'
    }
   },
   jobsList:{
    width: '100%',
    '& > li:nth-child(odd)':{
     backgroundColor: theme?.palette?.background?.paper ?? '#fff'
    }
   },
   jobListItem:{
    width: '100%',
    height: '56px'
   },
   AccordionLogs:{
    marginTop: '.5rem',
    padding: '.5rem',
    backgroundColor: theme?.palette?.background?.paper ?? '#fff'
   },
   button: {
    order: -1,
    marginRight: 0,
    marginLeft: '-20px',
    },
    modalLog: {
        display: 'flex',
        alignItems: 'center',
        width: '85%',
        height: '85%',
        justifyContent: 'center',
        margin: 'auto',
    },
    normalLogContainer: {
        height: '75vh',
        width: '100%',
    },
    modalLogContainer: {
        height: '100%',
        width: '100%',
    },
    log: {
       backgroundColor: theme?.palette?.background?.default ?? '#fff',
    },
}));